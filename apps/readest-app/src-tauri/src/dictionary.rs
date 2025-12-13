//! ECDICT 词典查询模块
//!
//! 提供批量查词接口，直接读取 bundled resources 中的 stardict.db
//! 避免复制数据库文件，实现 Zero-Copy 性能

use rusqlite::{Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use tauri::{command, AppHandle, Manager};

/// 词典查询结果
#[derive(Debug, Serialize, Deserialize)]
pub struct DictEntry {
    pub word: String,
    pub translation: String,
    pub phonetic: Option<String>,
    /// 词频/排名（数值越小越常见，用于分级过滤）
    pub frq: Option<i64>,
    /// 等级标签（如 "zk,gk,cet4,cet6,ky,toefl,ielts,gre"）
    pub tag: Option<String>,
    /// 英文释义
    pub definition: Option<String>,
    /// 词性（如 "n. / v. / adj."）
    pub pos: Option<String>,
    /// 时态变化（如 "p:did/d:done/i:doing/3:does"）
    pub exchange: Option<String>,
}

/// 获取 stardict.db 路径
///
/// Android: 从 app_data_dir 访问（需要通过 assets 复制）
/// 桌面端: 直接从 resource_dir 访问
fn get_dict_path(app: &AppHandle) -> Result<PathBuf, String> {
    // Android 和 iOS: 使用 app_data_dir
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        if let Ok(data_dir) = app.path().app_data_dir() {
            let db_path = data_dir.join("stardict.db");
            println!(
                "[Dictionary] Android/iOS - Checking app_data_dir: {:?}",
                db_path
            );
            if db_path.exists() {
                println!("[Dictionary] ✅ Found in app_data_dir");
                return Ok(db_path);
            } else {
                println!(
                    "[Dictionary] ❌ Not found in app_data_dir, needs to be copied from assets"
                );
                // 返回目标路径，让调用方知道应该复制到哪里
                // 首次启动时需要从 assets 复制
                return Err(format!(
                    "Dictionary not found at {:?}. Please ensure the database is copied to app data directory on first launch.",
                    db_path
                ));
            }
        }
        return Err("Failed to get app_data_dir".to_string());
    }

    // 桌面端: 直接从 resource_dir 访问
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        // 1. 尝试从 Tauri 资源目录获取（打包后的位置）
        if let Ok(resource_dir) = app.path().resource_dir() {
            let resource_path = resource_dir.join("stardict.db");
            println!("[Dictionary] Checking resource path: {:?}", resource_path);
            if resource_path.exists() {
                println!("[Dictionary] ✅ Found at resource dir");
                return Ok(resource_path);
            }
        }

        // 2. 开发模式：从项目的 src-tauri/resources 目录获取
        let possible_dev_paths = vec![
            // 相对于 target/debug 的路径
            std::env::current_exe()
                .ok()
                .and_then(|p| p.parent().map(|p| p.to_path_buf()))
                .map(|p| {
                    p.join("..")
                        .join("..")
                        .join("apps")
                        .join("readest-app")
                        .join("src-tauri")
                        .join("resources")
                        .join("stardict.db")
                }),
            // 相对于工作目录
            std::env::current_dir().ok().map(|p| {
                p.join("apps")
                    .join("readest-app")
                    .join("src-tauri")
                    .join("resources")
                    .join("stardict.db")
            }),
            // 直接从 src-tauri/resources (如果工作目录是 apps/readest-app)
            std::env::current_dir()
                .ok()
                .map(|p| p.join("src-tauri").join("resources").join("stardict.db")),
        ];

        for path_opt in possible_dev_paths {
            if let Some(path) = path_opt {
                let canonical = path.canonicalize().ok();
                println!(
                    "[Dictionary] Checking dev path: {:?} -> {:?}",
                    path, canonical
                );
                if let Some(ref p) = canonical {
                    if p.exists() {
                        println!("[Dictionary] ✅ Found at dev path");
                        return Ok(p.clone());
                    }
                }
                if path.exists() {
                    println!("[Dictionary] ✅ Found at dev path (non-canonical)");
                    return Ok(path);
                }
            }
        }

        Err("stardict.db not found in any location".to_string())
    }
}

/// 获取或创建数据库连接
fn get_connection(app: &AppHandle) -> Result<Connection, String> {
    let path = get_dict_path(app)?;

    // 以只读模式打开数据库
    Connection::open_with_flags(&path, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|e| format!("Failed to open database: {}", e))
}

/// 批量查询单词
///
/// # Arguments
/// * `words` - 要查询的单词列表
///
/// # Returns
/// 返回一个 HashMap，key 是小写单词，value 是翻译
#[command]
pub async fn lookup_words(
    app: AppHandle,
    words: Vec<String>,
) -> Result<HashMap<String, DictEntry>, String> {
    println!(
        "[Dictionary] lookup_words called with {} words",
        words.len()
    );

    if words.is_empty() {
        return Ok(HashMap::new());
    }

    // 获取数据库连接
    println!("[Dictionary] Getting connection...");
    let conn = match get_connection(&app) {
        Ok(c) => {
            println!("[Dictionary] ✅ Database connection successful");
            c
        }
        Err(e) => {
            println!("[Dictionary] ❌ Database connection failed: {}", e);
            return Err(e);
        }
    };

    // 构建 IN 查询（批量查询优化）
    // ECDICT 表结构: word, phonetic, definition, translation, pos, collins, oxford, tag, bnc, frq, exchange
    let placeholders: Vec<String> = words.iter().map(|_| "?".to_string()).collect();
    let query = format!(
        "SELECT word, translation, phonetic, frq, tag, definition, pos, exchange FROM stardict WHERE word IN ({}) COLLATE NOCASE",
        placeholders.join(", ")
    );

    let mut stmt = conn.prepare(&query).map_err(|e| {
        println!("[Dictionary] ❌ Prepare query failed: {}", e);
        format!("Failed to prepare query: {}", e)
    })?;

    // 绑定参数
    let params: Vec<&dyn rusqlite::ToSql> =
        words.iter().map(|w| w as &dyn rusqlite::ToSql).collect();

    let mut result = HashMap::new();

    let rows = stmt
        .query_map(params.as_slice(), |row| {
            Ok(DictEntry {
                word: row.get(0)?,
                translation: row.get(1)?,
                phonetic: row.get(2).ok(),
                frq: row.get(3).ok(),
                tag: row.get(4).ok(),
                definition: row.get(5).ok(),
                pos: row.get(6).ok(),
                exchange: row.get(7).ok(),
            })
        })
        .map_err(|e| {
            println!("[Dictionary] ❌ Query failed: {}", e);
            format!("Query failed: {}", e)
        })?;

    for entry in rows {
        if let Ok(entry) = entry {
            let key = entry.word.to_lowercase();
            result.insert(key, entry);
        }
    }

    println!(
        "[Dictionary] ✅ Found {} results for {} words",
        result.len(),
        words.len()
    );
    Ok(result)
}

/// 检查词典是否可用
#[command]
pub async fn check_dictionary(app: AppHandle) -> Result<bool, String> {
    match get_dict_path(&app) {
        Ok(path) => {
            println!("[Dictionary] Found at: {:?}", path);
            Ok(true)
        }
        Err(e) => {
            println!("[Dictionary] Not available: {}", e);
            Ok(false)
        }
    }
}

/// 获取词典信息
#[command]
pub async fn get_dictionary_info(app: AppHandle) -> Result<String, String> {
    let path = get_dict_path(&app)?;
    let conn = get_connection(&app)?;

    // 查询词条数量
    let count: i64 = conn
        .query_row("SELECT COUNT(*) FROM stardict", [], |row| row.get(0))
        .map_err(|e| format!("Failed to count entries: {}", e))?;

    Ok(format!("ECDICT: {} entries, path: {:?}", count, path))
}

/// 获取词典目标路径（用于前端复制）
///
/// 返回词典应该存放的位置，前端负责从 assets 复制到此位置
#[command]
#[allow(unused_variables)]
pub async fn get_dictionary_target_path(app: AppHandle) -> Result<String, String> {
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        if let Ok(data_dir) = app.path().app_data_dir() {
            let db_path = data_dir.join("stardict.db");
            println!("[Dictionary] Target path for mobile: {:?}", db_path);
            return Ok(db_path.to_string_lossy().to_string());
        }
        return Err("Failed to get app_data_dir".to_string());
    }

    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        // 桌面端不需要复制
        Err("Desktop platform does not need dictionary copy".to_string())
    }
}

/// 检查词典是否需要初始化（移动端专用）
#[command]
#[allow(unused_variables)]
pub async fn needs_dictionary_init(app: AppHandle) -> Result<bool, String> {
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        if let Ok(data_dir) = app.path().app_data_dir() {
            let db_path = data_dir.join("stardict.db");
            let needs_init = !db_path.exists();
            println!(
                "[Dictionary] Needs init: {} (path exists: {})",
                needs_init,
                db_path.exists()
            );
            return Ok(needs_init);
        }
        return Ok(true); // 无法获取路径，假设需要初始化
    }

    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        Ok(false) // 桌面端不需要初始化
    }
}

/// 从 APK assets 复制词典到 app_data_dir（移动端专用）
///
/// 使用 Tauri 的 asset resolver 读取 bundled resources
/// 然后写入应用数据目录
#[command]
#[allow(unused_variables)]
pub async fn copy_dictionary_to_app_data(app: AppHandle) -> Result<String, String> {
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        use std::fs;
        use std::io::Write;

        println!("[Dictionary] Starting copy_dictionary_to_app_data...");

        // 获取目标路径
        let data_dir = app
            .path()
            .app_data_dir()
            .map_err(|e| format!("Failed to get app_data_dir: {}", e))?;

        // 确保目录存在
        fs::create_dir_all(&data_dir).map_err(|e| format!("Failed to create data dir: {}", e))?;

        let target_path = data_dir.join("stardict.db");

        // 如果已经存在就跳过
        if target_path.exists() {
            println!(
                "[Dictionary] Dictionary already exists at {:?}",
                target_path
            );
            return Ok(format!("Already exists: {:?}", target_path));
        }

        println!("[Dictionary] Target path: {:?}", target_path);

        // 使用 Tauri 的 asset resolver 读取资源
        // Tauri 会将 bundle.resources 中的文件放到 root 位置
        // 配置: "resources/stardict.db" -> 实际路径: "stardict.db"
        let resolver = app.asset_resolver();

        // 尝试多种可能的路径格式（按优先级排序）
        let possible_paths = vec![
            "stardict.db",           // Tauri 默认：resources/X -> X
            "resources/stardict.db", // 完整路径备选
            "_up_/stardict.db",      // Android 特殊处理
            "_up_/resources/stardict.db",
        ];

        println!(
            "[Dictionary] Available asset paths to try: {:?}",
            possible_paths
        );

        let mut asset_data: Option<Vec<u8>> = None;

        for path in &possible_paths {
            println!("[Dictionary] Trying to resolve asset: '{}'", path);
            match resolver.get((*path).into()) {
                Some(asset) => {
                    println!(
                        "[Dictionary] ✅ Found asset at: '{}' (size: {} bytes)",
                        path,
                        asset.bytes().len()
                    );
                    asset_data = Some(asset.bytes().to_vec());
                    break;
                }
                None => {
                    println!("[Dictionary] ❌ Not found at: '{}'", path);
                }
            }
        }

        let data = asset_data.ok_or_else(|| {
            // 如果 asset_resolver 失败，尝试其他方法
            println!("[Dictionary] asset_resolver failed for all paths");
            
            // 尝试 resource_dir
            if let Ok(resource_dir) = app.path().resource_dir() {
                println!("[Dictionary] Trying resource_dir: {:?}", resource_dir);
                let resource_path = resource_dir.join("stardict.db");
                println!("[Dictionary] Resource path: {:?}, exists: {}", 
                         resource_path, resource_path.exists());
            }
            
            // 尝试 app_local_data_dir
            if let Ok(local_data) = app.path().app_local_data_dir() {
                println!("[Dictionary] app_local_data_dir: {:?}", local_data);
            }
            
            format!(
                "Failed to find stardict.db in assets. Tried: {:?}. bundle.resources on Android is a known limitation in Tauri 2.",
                possible_paths
            )
        })?;

        println!(
            "[Dictionary] Asset size: {} bytes ({:.1} MB)",
            data.len(),
            data.len() as f64 / 1024.0 / 1024.0
        );

        // 验证数据是否是有效的 SQLite 文件
        if data.len() < 100 {
            return Err(format!("Asset data too small ({} bytes), possibly corrupted", data.len()));
        }
        
        // SQLite 文件头检查
        if data.len() >= 16 {
            let header = &data[0..16];
            let sqlite_magic = b"SQLite format 3\0";
            if header == sqlite_magic {
                println!("[Dictionary] ✅ Valid SQLite file header detected");
            } else {
                println!("[Dictionary] ⚠️ Warning: File header doesn't match SQLite format");
                println!("[Dictionary] Header bytes: {:?}", &data[0..16.min(data.len())]);
            }
        }

        // 写入目标文件
        println!("[Dictionary] Writing to {:?}...", target_path);
        let mut file = fs::File::create(&target_path)
            .map_err(|e| format!("Failed to create target file: {}", e))?;

        file.write_all(&data)
            .map_err(|e| format!("Failed to write data: {}", e))?;

        println!(
            "[Dictionary] ✅ Successfully copied dictionary to {:?}",
            target_path
        );
        Ok(format!("Copied to: {:?}", target_path))
    }

    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        Err("Desktop platform does not need dictionary copy".to_string())
    }
}

/// 从 content:// URI 导入词典（Android 专用）
/// 
/// 使用 tauri-plugin-android-fs 读取 content:// URI 的内容
/// 然后写入 app_data_dir
#[command]
#[allow(unused_variables)]
pub async fn import_dictionary_from_uri(app: AppHandle, uri: String) -> Result<String, String> {
    #[cfg(target_os = "android")]
    {
        use std::fs;
        use std::io::{Read, Write};
        use tauri_plugin_android_fs::{AndroidFs, AndroidFsExt, convert_string_to_file_path};

        println!("[Dictionary] import_dictionary_from_uri called with: {}", uri);

        // 获取目标路径
        let data_dir = app.path().app_data_dir()
            .map_err(|e| format!("Failed to get app_data_dir: {}", e))?;
        
        fs::create_dir_all(&data_dir)
            .map_err(|e| format!("Failed to create data dir: {}", e))?;

        let target_path = data_dir.join("stardict.db");
        println!("[Dictionary] Target path: {:?}", target_path);

        // 将 URI 字符串转换为 FilePath
        let file_path = convert_string_to_file_path(&uri);
        
        println!("[Dictionary] FilePath created, opening file...");
        
        // 使用 android-fs 打开文件
        let android_fs = app.android_fs();
        let mut source_file = android_fs.open_file(&file_path)
            .map_err(|e| format!("Failed to open file: {:?}", e))?;
        
        // 读取文件内容
        println!("[Dictionary] Reading file content...");
        let mut content = Vec::new();
        source_file.read_to_end(&mut content)
            .map_err(|e| format!("Failed to read file: {}", e))?;
        
        println!("[Dictionary] Read {} bytes ({:.1} MB)", content.len(), content.len() as f64 / 1024.0 / 1024.0);

        // 写入目标文件
        println!("[Dictionary] Writing to {:?}...", target_path);
        let mut file = fs::File::create(&target_path)
            .map_err(|e| format!("Failed to create file: {}", e))?;
        
        file.write_all(&content)
            .map_err(|e| format!("Failed to write: {}", e))?;

        println!("[Dictionary] ✅ Successfully imported dictionary");
        Ok(format!("Imported to: {:?}", target_path))
    }

    #[cfg(not(target_os = "android"))]
    {
        Err("This command is Android-only".to_string())
    }
}


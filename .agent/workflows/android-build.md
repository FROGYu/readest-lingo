---
description: 快速构建 Android APK (仅 arm64)
---

# Android 快速构建

只构建 arm64 架构，速度比 universal 快 3-4 倍。

## 前置条件
- JAVA_HOME 需要设置为 Android Studio 的 JBR
- 确保 Android SDK 和 NDK 已安装

## 构建步骤

// turbo-all

1. 设置 Java 环境并构建 APK
```powershell
cd d:\Code\readest\apps\readest-app
$env:JAVA_HOME = 'D:\APP\Tool\Development\Android\Android Studio\jbr'
pnpm tauri android build --target aarch64
```

2. 签名 APK
```powershell
& "$env:LOCALAPPDATA\Android\Sdk\build-tools\35.0.0\apksigner.bat" sign --ks readestlingo.keystore --ks-pass pass:readestlingo123 --out readest-lingo-signed.apk "src-tauri\gen\android\app\build\outputs\apk\universal\release\app-universal-release-unsigned.apk"
```

## 输出
签名后的 APK: `apps/readest-app/readest-lingo-signed.apk`

## 常见问题

### 如果 Android 项目需要重新初始化
```powershell
cd d:\Code\readest\apps\readest-app
Remove-Item -Recurse -Force "src-tauri\gen\android"
$env:JAVA_HOME = 'D:\APP\Tool\Development\Android\Android Studio\jbr'
pnpm tauri android init
```

### 如果只需要重新打包（Rust 已编译）
```powershell
cd d:\Code\readest\apps\readest-app\src-tauri\gen\android
$env:JAVA_HOME = 'D:\APP\Tool\Development\Android\Android Studio\jbr'
.\gradlew.bat assembleUniversalRelease
```

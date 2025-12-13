---
description: 快速构建 Android APK (仅 arm64)
---

# Android 快速构建

只构建 arm64 架构，速度比 universal 快 3-4 倍。

## 前置条件
- JAVA_HOME 需要设置为 Android Studio 的 JBR

## 构建步骤

// turbo-all

1. 设置 Java 环境并构建 APK（仅 arm64）
```powershell
cd d:\Code\Python\Redest\readest\apps\readest-app
$env:JAVA_HOME = 'D:\APP\Tool\Development\Android\Android Studio\jbr'
pnpm tauri android build --target aarch64
```

2. 签名 APK
```powershell
& "$env:LOCALAPPDATA\Android\Sdk\build-tools\35.0.0\apksigner.bat" sign --ks readestlingo.keystore --ks-pass pass:readestlingo123 --out readest-lingo-signed.apk "src-tauri\gen\android\app\build\outputs\apk\arm64\release\app-arm64-release-unsigned.apk"
```

## 输出
签名后的 APK: `apps/readest-app/readest-lingo-signed.apk`


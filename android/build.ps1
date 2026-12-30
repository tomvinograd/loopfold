# Builds docs\Loopfold.apk with the tools in the AndroidBuild folder. A new version: raise versionCode and versionName in app\build.gradle.
$Tools = "D:\Tom'sStuff\AndroidBuild"
$env:JAVA_HOME = (Get-ChildItem "$Tools\jdk" -Directory | Select-Object -First 1).FullName
$env:ANDROID_HOME = "$Tools\sdk"
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
Set-Location $PSScriptRoot
"sdk.dir=" + ($env:ANDROID_HOME -replace '\\', '\\' -replace ':', '\:') | Set-Content -Encoding ascii local.properties
cmd /c "`"$Tools\gradle\gradle-8.7\bin\gradle.bat`" --no-daemon assembleRelease assembleDebug 2>&1"
if ($LASTEXITCODE -ne 0) { throw "Gradle build failed" }
Copy-Item "app\build\outputs\apk\release\app-release.apk" "$PSScriptRoot\..\docs\Loopfold.apk" -Force
Write-Host "APK ready: docs\Loopfold.apk"

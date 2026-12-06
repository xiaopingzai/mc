@echo off
chcp 936 >nul
title OpusMC 软件渲染启动器
setlocal

rem OpusMC 需要 WebGL2。Windows 7 / 老显卡上 Direct3D 11 常常不可用，
rem 这个启动器让浏览器改用软件渲染（SwiftShader）打开游戏，不依赖显卡驱动。
rem 只对这次启动的独立窗口生效，不改你原来的浏览器设置和账号。

set "URL=https://xiaopingzai.github.io/mc/?nocache=1"
set "PROFILE=%LOCALAPPDATA%\OpusMC-SoftwareGL"
set "FLAGS=--enable-unsafe-swiftshader --use-angle=swiftshader --ignore-gpu-blocklist --disable-gpu-driver-bug-workarounds --disable-gpu-watchdog --new-window"

set "EXE="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "EXE=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined EXE if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "EXE=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined EXE if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" set "EXE=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if not defined EXE if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "EXE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if not defined EXE if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "EXE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not defined EXE if exist "%LocalAppData%\Microsoft\Edge\Application\msedge.exe" set "EXE=%LocalAppData%\Microsoft\Edge\Application\msedge.exe"

if not defined EXE call :fromreg chrome.exe
if not defined EXE call :fromreg msedge.exe

if not defined EXE (
  echo.
  echo   没有找到 Chrome 或 Edge。
  echo.
  echo   请先安装其中一个：
  echo     Chrome  https://www.google.cn/chrome/
  echo     Edge    https://www.microsoft.com/edge
  echo.
  echo   安装后重新双击本文件即可。
  echo.
  pause
  exit /b 1
)

echo.
echo   浏览器：%EXE%
echo   正在用软件渲染打开 OpusMC ...
echo.

if not exist "%PROFILE%" mkdir "%PROFILE%" >nul 2>nul
start "" "%EXE%" --user-data-dir="%PROFILE%" %FLAGS% "%URL%"

echo   已发出启动命令。
echo   如果没有出现新窗口，说明这个浏览器版本删掉了软件渲染模块，
echo   请改用 Firefox 115 ESR（Windows 7 可用），或换一台设备。
echo.
echo   新窗口里打开 tools\webgl-diag.html 可以确认是不是软件渲染。
echo.
timeout /t 6 >nul
exit /b 0

:fromreg
for /f "tokens=2,*" %%A in ('reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\%~1" /ve 2^>nul ^| find "REG_SZ"') do (
  if exist "%%~B" set "EXE=%%~B"
)
if not defined EXE for /f "tokens=2,*" %%A in ('reg query "HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\%~1" /ve 2^>nul ^| find "REG_SZ"') do (
  if exist "%%~B" set "EXE=%%~B"
)
exit /b 0

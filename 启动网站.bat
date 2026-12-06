@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo ==============================================
echo    "你说的队" 团队项目协作平台 - 启动器
echo ==============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [错误] 没有找到 Node.js，请先安装 Node.js 22 或更高版本
    echo 下载地址: https://nodejs.org/
    pause
    exit /b 1
)

if not exist node_modules (
    echo 第一次运行，正在安装依赖，约需 1-2 分钟，请耐心等待...
    echo.
    call npm install
    if errorlevel 1 (
        echo.
        echo [错误] 依赖安装失败，请检查网络连接后重试
        pause
        exit /b 1
    )
)

if not exist .next\BUILD_ID (
    echo 首次运行，正在构建网站，约需 1 分钟...
    echo.
    call npm run build
    if errorlevel 1 (
        echo.
        echo [错误] 构建失败，请把上面的错误信息发给组长
        pause
        exit /b 1
    )
)

echo 正在启动网站服务...
echo.
echo 启动后请在浏览器访问: http://localhost:3000
echo 关闭本窗口即可停止网站
echo.
call npm start

echo.
echo 网站已停止运行
pause
@echo off
chcp 65001 >nul
title 选调罗盘 - 本地选岗工作台
cd /d "%~dp0"

where py >nul 2>nul
if not errorlevel 1 (
  py -3 server.py
) else (
  where python >nul 2>nul
  if not errorlevel 1 (
    python server.py
  ) else (
    echo [提示] 没有找到 Python，可直接双击 index.html 使用；或安装 Python 3 后重试。
    pause
  )
)
if errorlevel 1 pause

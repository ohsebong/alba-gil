@echo off
rem 매일 아침: 다산동·구리시 청소년 가능 공고를 새로 모아 웹(GitHub Pages)에 올림
chcp 65001 >nul
cd /d "D:\콘텐츠\알바찾기"
set PYTHONIOENCODING=utf-8
"C:\Python314\python.exe" -I tools\fetch_teen_jobs.py > tools\last_run.log 2>&1
if errorlevel 1 exit /b 1
git add data/teen_jobs.js
git diff --cached --quiet && exit /b 0
git commit -q -m "청소년 가능 공고 자동 갱신" >> tools\last_run.log 2>&1
git push -q >> tools\last_run.log 2>&1

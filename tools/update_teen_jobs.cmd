@echo off
rem Daily: collect teen-eligible job postings and publish to GitHub Pages
cd /d "%~dp0.."
set PYTHONIOENCODING=utf-8
"C:\Python314\python.exe" -I tools\fetch_teen_jobs.py > tools\last_run.log 2>&1
if errorlevel 1 exit /b 1
git add data/teen_jobs.js
git diff --cached --quiet && exit /b 0
git commit -q -m "auto: update teen jobs" >> tools\last_run.log 2>&1
git push -q >> tools\last_run.log 2>&1

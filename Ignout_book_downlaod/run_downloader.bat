@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"

:menu
cls
echo ============================================================
echo   IGNOU Book ^& Question Paper Downloader
echo ============================================================
echo   Programs:  0 = ALL   1 = MCA_new   2 = BCA_new   3 = PGDCA_new
echo ------------------------------------------------------------
echo   Study Material:
echo     J0 / J1 / J2 / J3   -^> Create JSON (+ Verify)
echo     D0 / D1 / D2 / D3   -^> Download PDFs
echo     V0 / V1 / V2 / V3   -^> Verify JSON
echo   Question Papers:
echo     QJ0 / QJ1 / QJ2 / QJ3 -^> Create Question Papers JSON
echo     QD0 / QD1 / QD2 / QD3 -^> Download Question Papers
echo   Watermark Cleaner (saves to down_clean/):
echo     W0 / W1 / W2 / W3     -^> Remove Watermark from downloaded PDFs
echo   Other:
echo     Exit           -^> Quit
echo ============================================================
set "CMD="
set /p "CMD=Enter command (e.g. J1, D1, QJ1, QD1, Exit): "

if /i "%CMD%"=="Exit" goto end_script
if /i "%CMD%"=="E" goto end_script
if /i "%CMD%"=="0" goto end_script
if "%CMD%"=="" goto menu

set "TYPE=study_material"
set "ACT=%CMD:~0,1%"
set "PRG=%CMD:~1,1%"

if /i "%ACT%"=="Q" (
    set "TYPE=question_papers"
    set "ACT=%CMD:~1,1%"
    set "PRG=%CMD:~2,1%"
)

set "PROGRAM="
if "%PRG%"=="0" set "PROGRAM=all"
if "%PRG%"=="1" set "PROGRAM=mca_new"
if "%PRG%"=="2" set "PROGRAM=bca_new"
if "%PRG%"=="3" set "PROGRAM=pgdca_new"

if "%PROGRAM%"=="" (
    echo.
    echo [Error] Invalid program number "%PRG%". Use 0 ^(ALL^), 1 ^(MCA^), 2 ^(BCA^), or 3 ^(PGDCA^).
    pause
    goto menu
)

if /i "%ACT%"=="J" goto do_collect
if /i "%ACT%"=="V" goto do_verify
if /i "%ACT%"=="D" goto do_download
if /i "%ACT%"=="W" goto do_watermark

echo.
echo [Error] Invalid command "%CMD%". Use J1, D1, V1, QJ1, QD1, or Exit.
pause
goto menu

:do_collect
echo.
python scripts\ignou_downloader_cli.py collect --program %PROGRAM% --type %TYPE%
echo.
pause
goto menu

:do_verify
echo.
python scripts\ignou_downloader_cli.py verify --program %PROGRAM%
echo.
pause
goto menu

:do_download
echo.
echo Download %PROGRAM% (%TYPE%):
echo   1. Full Program
echo   2. Particular Semester (just enter number: 1, 2, 3...)
echo   3. Particular Course (pick from numbered list)
echo   0. Back to Menu
set "DOPT="
set /p "DOPT=Choose [1/2/3/0]: "

if "%DOPT%"=="0" goto menu
if "%DOPT%"=="1" goto dl_full
if "%DOPT%"=="2" goto dl_sem_ask
if "%DOPT%"=="3" goto dl_course_ask
goto do_download

:dl_full
echo.
python scripts\ignou_downloader_cli.py download --program %PROGRAM% --type %TYPE%
echo.
pause
goto menu

:dl_sem_ask
set "SEM_NUM="
set /p "SEM_NUM=Enter Semester Number (1-6): "
if "%SEM_NUM%"=="" goto do_download
echo.
python scripts\ignou_downloader_cli.py download --program %PROGRAM% --type %TYPE% --semester "%SEM_NUM%"
echo.
pause
goto menu

:dl_course_ask
echo.
python scripts\ignou_downloader_cli.py download --program %PROGRAM% --type %TYPE% --pick-course
echo.
pause
goto menu

:do_watermark
echo.
python scripts\ignou_downloader_cli.py clean-watermark --program %PROGRAM%
echo.
pause
goto menu

:end_script
echo.
echo Bye!
endlocal
exit /b 0

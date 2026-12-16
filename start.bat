@echo off
setlocal
cd /d "%~dp0"

echo Initializing the local PlotLedger database and synthetic demo data...
python -m plotledger.database
if errorlevel 1 (
    echo Database initialization failed. See the error above.
    exit /b 1
)
python -m plotledger.seed
if errorlevel 1 (
    echo Database initialization failed. See the error above.
    exit /b 1
)

echo Starting PlotLedger at http://127.0.0.1:8000
echo Press Ctrl+C to stop the server.
python -m plotledger.server

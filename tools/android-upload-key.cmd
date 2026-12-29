@echo off
setlocal
if not defined JAVA_HOME set "JAVA_HOME=%~dp0..\..\nakgo-android-tools\jdk-21.0.13.1+2"
set "TOOL=%JAVA_HOME%\bin\keytool.exe"
set "DIR=%LOCALAPPDATA%\NakGoSigning"
set "KEY=%DIR%\upload.p12"
if not exist "%TOOL%" goto fail
if not exist "%DIR%" mkdir "%DIR%" || goto fail
if exist "%KEY%" goto verify
if exist "%DIR%\upload.pem" goto fail
echo Only for a NEW Play upload key. Do not replace an existing Play key.
echo Use a unique password from your password manager. Input is hidden.
choice /C YN /M "Create a new local NakGo upload key"
if not "%errorlevel%"=="1" exit /b 1
"%TOOL%" -genkeypair -alias upload -keystore "%KEY%" -storetype PKCS12 -keyalg RSA -keysize 3072 -validity 10950 -dname "CN=NakGo Upload" || goto fail
:verify
echo Confirm the password to check the key. Never share the .p12 file.
"%TOOL%" -list -v -keystore "%KEY%" -alias upload || goto fail
if not exist "%DIR%\upload.pem" "%TOOL%" -exportcert -rfc -alias upload -keystore "%KEY%" -file "%DIR%\upload.pem" || goto fail
echo Back up the encrypted .p12 offline. Only upload.pem is public.
echo %DIR%
pause
exit /b 0
:fail
echo Stopped. Check Java, key and certificate. No automatic replacement.
pause
exit /b 1

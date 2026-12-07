# Windows Desktop Controller

The desktop application is a Windows GUI for starting, stopping, and monitoring the local VisDrone services. It works with the existing simulator, Python backend, YOLO model, ByteTrack configuration, and IBVS controller.

It is a controller rather than a bundled AI runtime: the project files and Python environment remain alongside the installed application.

## Requirements

- Windows 10 or Windows 11, 64-bit
- Python 3.11 or newer on the build machine
- PowerShell
- Internet access for the first-run setup and dependency downloads
- Inno Setup 6 if you want to produce the installer

## Build the desktop executable

Run PowerShell from the repository root:

\`\`\`powershell
powershell -NoLogo -NoProfile -ExecutionPolicy Bypass -File .\desktop\build_windows.ps1
\`\`\`

The PyInstaller output is written to:

\`\`\`text
desktop\dist\VisDrone3D\VisDrone3D.exe
\`\`\`

PyInstaller creates an \`onedir\` application. The executable output folder by itself is not a complete simulator installation: the desktop controller also needs the repository's \`scripts/\`, \`backend/\`, \`js/\`, \`css/\`, \`assets/\`, and configuration files.

## Build the Windows installer

1. Build the desktop executable using the command above.
2. Install Inno Setup 6 on the build machine.
3. Open \`installer/VisDrone3D.iss\` in the Inno Setup Compiler.
4. Compile the script. The installer includes the project files and the PyInstaller application folder.

The resulting setup package is named \`VisDrone3D-Setup.exe\`. The current GitHub Actions workflow builds and deploys the website only; it does not generate this installer.

## Install and run

1. Run \`VisDrone3D-Setup.exe\`.
2. Launch **VisDrone 3D Simulator** from the Start menu or desktop shortcut.
3. Select **Start Simulation**.
4. On first run, the launcher prepares a Python 3.11 environment, installs the local requirements, retrieves the model weights and missing 3D assets, and verifies the downloads.
5. When the backend and frontend are ready, the simulator opens in the browser. Use **Open Simulator** to reopen it later.
6. Select **Stop Simulation** to stop the services started by the application.

The local services use:

- Frontend: http://127.0.0.1:8080/
- Backend health endpoint: http://127.0.0.1:8000/health

## Logs and troubleshooting

Runtime logs are stored under \`.visdrone-runtime/\` in the application directory. The desktop window also displays recent launcher, backend, and frontend output.

If startup fails, check the activity log and confirm that ports 8000 and 8080 are not already in use. The stop script checks process command lines before stopping a process, so unrelated applications are left untouched.

## Implementation notes

- The local model input size is configured as 512×512.
- ByteTrack settings are loaded from \`configs/bytetrack_custom.yaml\`.
- The backend reports model, tracker, IBVS, and compute-device status through its health endpoint.
- Downloaded model weights and GLB assets are kept locally and are excluded from Git.

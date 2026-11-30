#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif

[Setup]
AppId={{8A0D7F4B-7F16-4A03-A9D8-27938B4E90D1}
AppName=VisDrone 3D Simulator
AppVersion={#AppVersion}
AppPublisher=aaf702
DefaultDirName={localappdata}\Programs\VisDrone3D
DefaultGroupName=VisDrone 3D Simulator
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64
ArchitecturesInstallIn64BitMode=x64
OutputBaseFilename=VisDrone3D-Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
Uninstallable=yes

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Additional shortcuts:"; Flags: unchecked
Name: "launchapp"; Description: "Start the simulator when setup finishes"; Flags: checkedonce

[Files]
Source: "..\*"; DestDir: "{app}"; Excludes: ".git\*,work\*,.venv\*,.local-app\*,diagnostics\*,backups\*,backup_*\*,node_modules\*,dist\*,models\*.pt,models\*.onnx,assets\models\*.glb,assets\basis\*.js,assets\basis\*.wasm"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\VisDrone 3D Simulator\Start simulator"; Filename: "{app}\START_LOCAL_APP.bat"; WorkingDir: "{app}"
Name: "{autoprograms}\VisDrone 3D Simulator\Stop simulator"; Filename: "{app}\STOP_LOCAL_APP.bat"; WorkingDir: "{app}"
Name: "{autodesktop}\VisDrone 3D Simulator"; Filename: "{app}\START_LOCAL_APP.bat"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoLogo -NoProfile -ExecutionPolicy Bypass -File ""{app}\scripts\start_local_app.ps1"""; Description: "Start VisDrone 3D Simulator"; Flags: postinstall skipifsilent; Tasks: launchapp


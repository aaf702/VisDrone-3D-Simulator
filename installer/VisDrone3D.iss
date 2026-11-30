#ifndef AppVersion
  #define AppVersion "1.1.0"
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
CloseApplications=force
RestartApplications=no

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Additional shortcuts:"; Flags: checkedonce
Name: "launchapp"; Description: "Launch VisDrone 3D after setup finishes"; Flags: checkedonce

[Files]
Source: "..\*"; DestDir: "{app}"; Excludes: ".git\*,work\*,.venv\*,.local-app\*,.visdrone-runtime\*,diagnostics\*,backups\*,backup_*\*,node_modules\*,dist\*,desktop\build\*,desktop\dist\*,desktop\__pycache__\*,*.pt,*.onnx,*.glb,*.pyc,*.pyd,assets\basis\*.js,assets\basis\*.wasm"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\desktop\dist\VisDrone3D\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\VisDrone 3D Simulator"; Filename: "{app}\VisDrone3D.exe"; WorkingDir: "{app}"
Name: "{autodesktop}\VisDrone 3D Simulator"; Filename: "{app}\VisDrone3D.exe"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\VisDrone3D.exe"; Description: "Launch VisDrone 3D Simulator"; Flags: postinstall skipifsilent; Tasks: launchapp

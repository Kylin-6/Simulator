[Setup]
AppId=ARTINX-Soul-Full
AppName=ARTINX-Soul
AppVersion={#Version}
AppPublisher=ARTINX
DefaultDirName={localappdata}\Programs\ARTINX-Soul
DisableDirPage=no
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
WizardStyle=modern
SetupIconFile={#Stage}\app.ico
UninstallDisplayIcon={app}\ARTINX-Soul.exe
OutputDir={#Out}
OutputBaseFilename=ARTINX-Soul-Setup
Compression=lzma2/fast
SolidCompression=yes
CloseApplications=yes
RestartApplications=no
AppMutex=Local\ARTINX-Soul-Full-Running

[Languages]
Name: "zh"; MessagesFile: "{#Chinese}"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"

[Files]
Source: "{#Stage}\ARTINX-Soul\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs

[Icons]
Name: "{userprograms}\ARTINX-Soul"; Filename: "{app}\ARTINX-Soul.exe"; WorkingDir: "{app}"
Name: "{userdesktop}\ARTINX-Soul"; Filename: "{app}\ARTINX-Soul.exe"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\ARTINX-Soul.exe"; Description: "{cm:LaunchProgram,ARTINX-Soul}"; Flags: nowait postinstall skipifsilent

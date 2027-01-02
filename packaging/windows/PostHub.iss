; PostHub Windows installer (Inno Setup 6.3+ / 7).
; Build with packaging/windows/build.ps1; do not commit generated artifacts.

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#ifndef SourceDir
  #error SourceDir must point at the staged PostHub-vX.Y.Z-Windows-x64 directory.
#endif
#ifndef OutputDir
  #define OutputDir "out"
#endif

#define AppName "PostHub"
#define AppPublisher "PostHub"
#define AppExeName "PostHub.exe"

[Setup]
AppId={{AABB63A8-917C-473B-B18E-C3613E004121}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher={#AppPublisher}
AppPublisherURL=https://github.com/FelixJiashengFu/PostHub
AppSupportURL=https://github.com/FelixJiashengFu/PostHub/issues
AppUpdatesURL=https://github.com/FelixJiashengFu/PostHub/releases
VersionInfoVersion={#AppVersion}.0
VersionInfoProductVersion={#AppVersion}
VersionInfoTextVersion={#AppVersion}
VersionInfoCompany={#AppPublisher}
VersionInfoDescription=PostHub Windows installer
DefaultDirName={autopf}\PostHub
DefaultGroupName=PostHub
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputDir={#OutputDir}
OutputBaseFilename=PostHub-v{#AppVersion}-Windows-x64-Setup
SetupIconFile=PostHub.ico
UninstallDisplayIcon={app}\PostHub.exe
UninstallDisplayName={#AppName}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
RestartApplications=no
AllowNoIcons=yes
DisableWelcomePage=no
SetupLogging=yes

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"
Name: "chinesesimplified"; MessagesFile: "compiler:Languages\ChineseSimplified.isl"

[CustomMessages]
english.StartupGroup=Startup
chinesesimplified.StartupGroup=启动
english.StartupTask=Start PostHub in the background when I sign in
chinesesimplified.StartupTask=登录 Windows 时在后台启动 PostHub
english.LaunchApp=Start PostHub now
chinesesimplified.LaunchApp=立即启动 PostHub

[Tasks]
Name: "startup"; Description: "{cm:StartupTask}"; GroupDescription: "{cm:StartupGroup}"; Flags: checkedonce
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\PostHub"; Filename: "{app}\{#AppExeName}"
Name: "{autodesktop}\PostHub"; Filename: "{app}\{#AppExeName}"; Tasks: desktopicon

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "PostHub"; ValueData: """{app}\{#AppExeName}"" --background"; Flags: uninsdeletevalue; Tasks: startup

[Run]
Filename: "{app}\{#AppExeName}"; Description: "{cm:LaunchApp}"; Flags: nowait postinstall skipifsilent

[UninstallRun]
Filename: "{app}\{#AppExeName}"; Parameters: "--quit"; Flags: runhidden waituntilterminated; RunOnceId: "StopPostHub"

[Code]
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  ResultCode: Integer;
  ExistingExe: String;
begin
  Result := '';
  ExistingExe := ExpandConstant('{app}\PostHub.exe');
  if FileExists(ExistingExe) then
  begin
    Exec(ExistingExe, '--quit', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  end;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  RunKey: String;
  Value: String;
begin
  // The tray menu can enable start at sign-in even when the installer task was cleared.
  // Remove only an entry that still points at this installation's executable.
  if CurUninstallStep = usUninstall then
  begin
    RunKey := 'Software\Microsoft\Windows\CurrentVersion\Run';
    if RegQueryStringValue(HKCU, RunKey, 'PostHub', Value) then
    begin
      if CompareText(Value, '"' + ExpandConstant('{app}\PostHub.exe') + '" --background') = 0 then
        RegDeleteValue(HKCU, RunKey, 'PostHub');
    end;
  end;
end;

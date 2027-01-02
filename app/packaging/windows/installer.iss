; Keep the AppId and uninsNNN files where the NSH updater expects them.
[Setup]
AppId={#AppId}
AppName=renCal
AppVersion={#AppVersion}
VersionInfoVersion={#AppVersion}
AppPublisher=T4T5
AppPublisherURL=https://rencal.org
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
DefaultDirName={localappdata}\Programs\renCal
DisableDirPage=yes
DisableProgramGroupPage=yes
WizardStyle=modern
SetupIconFile=renCal\nsh\icon.ico
UninstallDisplayIcon={app}\renCal.exe
UninstallDisplayName=renCal
ChangesAssociations=yes
CloseApplications=yes
RestartApplications=no
OutputDir=.
OutputBaseFilename=renCal-{#AppVersion}-windows-x86_64-setup
Compression=lzma2
SolidCompression=yes
#ifdef SignRelease
SignTool=authenticode
SignedUninstaller=yes
#endif

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; Flags: unchecked

[InstallDelete]
; Remove stale assets and providers on upgrade. Calendar data lives elsewhere.
Type: filesandordirs; Name: "{app}\nsh"
Type: files; Name: "{app}\providers\caldir-provider-*.exe"

[Files]
Source: "renCal\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs

[Icons]
Name: "{userprograms}\renCal"; Filename: "{app}\renCal.exe"; AppUserModelID: "{#AppId}"
Name: "{userdesktop}\renCal"; Filename: "{app}\renCal.exe"; AppUserModelID: "{#AppId}"; Tasks: desktopicon

[Run]
Filename: "{app}\renCal.exe"; Description: "{cm:LaunchProgram,renCal}"; Flags: nowait postinstall skipifsilent

[UninstallRun]
Filename: "{app}\renCal.exe"; Parameters: "--nsh-unregister"; Flags: runhidden waituntilterminated skipifdoesntexist; RunOnceId: "unregister"

[UninstallDelete]
; In-app updates can add files that the original installer never saw.
Type: filesandordirs; Name: "{app}\nsh"
Type: files; Name: "{app}\providers\caldir-provider-*.exe"
Type: dirifempty; Name: "{app}\providers"
Type: filesandordirs; Name: "{app}\.nsh-updater-*"

[Code]
function InitializeUninstall(): Boolean;
var
  Exe: String;
begin
  Result := True;
  Exe := ExpandConstant('{app}\renCal.exe');
  if FileExists(Exe) then
    try
      TFileStream.Create(Exe, fmOpenReadWrite or fmShareDenyNone).Free;
    except
      SuppressibleMsgBox('Windows is still using renCal. Choose Quit renCal from the system tray, then try again.', mbError, MB_OK, IDOK);
      Result := False;
    end;
end;

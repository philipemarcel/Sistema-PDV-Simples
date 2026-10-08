; Script de Instalação - Inno Setup 6
; Dani Cristina Store • PDV & Gestão (Desktop Nativo com Electron)

#define MyAppName "Dani Cristina Store • PDV & Gestão"
#define MyAppShortName "Dani Cristina PDV"
#define MyAppVersion "1.0.0"
#define MyAppPublisher "Dani Cristina Store"
#define MyAppExeName "DaniCristinaPDV.exe"

[Setup]
AppId={{D814FA79-3E9C-4C92-A227-2DF0B236F6F9}}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={autopf}\Dani Cristina PDV
UsePreviousAppDir=yes
AppendDefaultDirName=no
DefaultGroupName={#MyAppName}
AllowNoIcons=yes
OutputDir=dist
OutputBaseFilename=Instalador_Dani_Cristina_PDV
SetupIconFile=public\favicon.ico
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
PrivilegesRequiredOverridesAllowed=commandline dialog
DisableProgramGroupPage=yes
ArchitecturesInstallIn64BitMode=x64
UninstallDisplayIcon={app}\resources\app\public\favicon.ico

[Languages]
Name: "brazilianportuguese"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: checkedonce

[Dirs]
Name: "{app}"; Permissions: users-full
Name: "{app}\uploads"; Permissions: users-full
Name: "{app}\uploads\produtos"; Permissions: users-full

[Files]
; 1. Runtime do Electron (Executável renomeado para DaniCristinaPDV.exe e bibliotecas)
Source: "node_modules\electron\dist\electron.exe"; DestDir: "{app}"; DestName: "DaniCristinaPDV.exe"; Flags: ignoreversion
Source: "node_modules\electron\dist\*.dll"; DestDir: "{app}"; Flags: ignoreversion
Source: "node_modules\electron\dist\*.bin"; DestDir: "{app}"; Flags: ignoreversion
Source: "node_modules\electron\dist\*.pak"; DestDir: "{app}"; Flags: ignoreversion
Source: "node_modules\electron\dist\*.dat"; DestDir: "{app}"; Flags: ignoreversion
Source: "node_modules\electron\dist\locales\*"; DestDir: "{app}\locales"; Flags: ignoreversion recursesubdirs createallsubdirs

; 2. Código e recursos da aplicação em resources\app
Source: "main.js"; DestDir: "{app}\resources\app"; Flags: ignoreversion
Source: "preload.cjs"; DestDir: "{app}\resources\app"; Flags: ignoreversion
Source: "preload.js"; DestDir: "{app}\resources\app"; Flags: ignoreversion
Source: "package.json"; DestDir: "{app}\resources\app"; Flags: ignoreversion
Source: "public\*"; DestDir: "{app}\resources\app\public"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "src\*"; DestDir: "{app}\resources\app\src"; Flags: ignoreversion recursesubdirs createallsubdirs

; 3. Dependências de Produção (com better-sqlite3 e sharp; exclui a pasta electron do node_modules para evitar duplicar 190MB)
Source: "node_modules\*"; DestDir: "{app}\resources\app\node_modules"; Flags: ignoreversion recursesubdirs createallsubdirs; Excludes: "electron\*"

; 4. Banco de dados (apenas se não existir, e NUNCA remove na desinstalação)
Source: "dist\pdv_clean.db"; DestDir: "{app}"; DestName: "pdv.db"; Flags: onlyifdoesntexist uninsneveruninstall; Permissions: users-full

; 5. Uploads (preserva fotos cadastradas na desinstalação)
Source: "uploads\*"; DestDir: "{app}\uploads"; Flags: onlyifdoesntexist recursesubdirs createallsubdirs uninsneveruninstall; Permissions: users-full

[Icons]
Name: "{group}\{#MyAppShortName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\resources\app\public\favicon.ico"
Name: "{group}\{cm:UninstallProgram,{#MyAppShortName}}"; Filename: "{uninstallexe}"; IconFilename: "{app}\resources\app\public\favicon.ico"
Name: "{autodesktop}\{#MyAppShortName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\resources\app\public\favicon.ico"; Tasks: desktopicon

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppShortName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent

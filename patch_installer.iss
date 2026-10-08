; ==============================================================================
; Script de Patch Incremental - Inno Setup 6
; Dani Cristina Store • PDV & Gestão (Atualizador Rápido de Código)
; ==============================================================================
; Este instalador substitui EXCLUSIVAMENTE os arquivos de código em resources\app.
; NUNCA substitui ou toca no banco de dados (pdv.db), fotos ou personalizações.
; ==============================================================================

#define MyAppName "Patch de Atualização - Dani Cristina PDV"
#define MyAppShortName "Dani Cristina PDV"
#define MyAppVersion "1.1.0"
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
AllowNoIcons=yes
OutputDir=dist
OutputBaseFilename=Patch_Dani_Cristina_PDV_v{#MyAppVersion}
SetupIconFile=public\favicon.ico
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
PrivilegesRequiredOverridesAllowed=commandline dialog
DisableProgramGroupPage=yes
ArchitecturesInstallIn64BitMode=x64

[Languages]
Name: "brazilianportuguese"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"

[Messages]
brazilianportuguese.WelcomeLabel1=Atualização do Sistema PDV
brazilianportuguese.WelcomeLabel2=Este assistente instalará apenas as atualizações e correções no código do sistema.%n%nSeus dados (vendas, clientes, estoque e personalização de cores) estão 100% seguros e não serão alterados.%n%nCertifique-se de que o PDV esteja fechado antes de continuar.

[Files]
; Apenas arquivos de código atualizados dentro de resources\app
; NENHUM binário do Electron, banco de dados ou pasta de uploads é empacotado aqui!
Source: "main.js"; DestDir: "{app}\resources\app"; Flags: ignoreversion
Source: "preload.cjs"; DestDir: "{app}\resources\app"; Flags: ignoreversion
Source: "preload.js"; DestDir: "{app}\resources\app"; Flags: ignoreversion
Source: "package.json"; DestDir: "{app}\resources\app"; Flags: ignoreversion
Source: "public\*"; DestDir: "{app}\resources\app\public"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "src\*"; DestDir: "{app}\resources\app\src"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "vendor\*"; DestDir: "{app}\resources\app\vendor"; Flags: ignoreversion recursesubdirs createallsubdirs skipifsourcedoesntexist

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "Abrir o PDV Atualizado"; Flags: nowait postinstall skipifsilent

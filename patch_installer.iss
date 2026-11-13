; ==============================================================================
; Script de Patch Incremental - Inno Setup 6
; PDV Simples Phystems (Atualizador Rápido de Código)
; ==============================================================================
; Este instalador substitui EXCLUSIVAMENTE os arquivos de código em resources\app.
; Preserva banco, fotos e personalizações. Materializa o tema antigo antes de atualizar.
; ==============================================================================

#define MyAppName "Patch de Atualização - PDV Simples Phystems"
#define MyAppShortName "PDV Simples Phystems"
#define MyAppVersion "1.5.14"
#define MyAppPublisher "Phystems"
#define MyAppExeName "PDVSimplesPhystems.exe"

[Setup]
AppId={{D814FA79-3E9C-4C92-A227-2DF0B236F6F9}}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={autopf}\PDV Simples Phystems
UsePreviousAppDir=yes
AppendDefaultDirName=no
AllowNoIcons=yes
OutputDir=dist
OutputBaseFilename=Patch_PDV_Simples_Phystems_v{#MyAppVersion}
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
Source: "scripts\preserve_customization.cjs"; Flags: dontcopy
; Apenas arquivos de código atualizados dentro de resources\app
; NENHUM binário do Electron, banco de dados ou pasta de uploads é empacotado aqui!
Source: "main.js"; DestDir: "{app}\resources\app"; Flags: ignoreversion
Source: "preload.cjs"; DestDir: "{app}\resources\app"; Flags: ignoreversion
Source: "package.json"; DestDir: "{app}\resources\app"; Flags: ignoreversion
Source: "public\*"; DestDir: "{app}\resources\app\public"; Excludes: "*.backup,*_ref.png,*_ref.jpg,ref_*.png,ref_*.jpg,*.png,*.jpg,*.jpeg,*.webp,*.gif,*.svg,*.ico,*.bmp,*.avif,*.woff,*.woff2,*.ttf,*.otf"; Flags: ignoreversion recursesubdirs createallsubdirs
; Imagens e fontes existentes pertencem à instalação: nunca substituí-las em um patch.
Source: "public\*.png"; DestDir: "{app}\resources\app\public"; Excludes: "*_ref.png,ref_*.png"; Flags: onlyifdoesntexist recursesubdirs createallsubdirs skipifsourcedoesntexist
Source: "public\*.jpg"; DestDir: "{app}\resources\app\public"; Excludes: "*_ref.jpg,ref_*.jpg"; Flags: onlyifdoesntexist recursesubdirs createallsubdirs skipifsourcedoesntexist
Source: "public\*.jpeg"; DestDir: "{app}\resources\app\public"; Flags: onlyifdoesntexist recursesubdirs createallsubdirs skipifsourcedoesntexist
Source: "public\*.webp"; DestDir: "{app}\resources\app\public"; Flags: onlyifdoesntexist recursesubdirs createallsubdirs skipifsourcedoesntexist
Source: "public\*.gif"; DestDir: "{app}\resources\app\public"; Flags: onlyifdoesntexist recursesubdirs createallsubdirs skipifsourcedoesntexist
Source: "public\*.svg"; DestDir: "{app}\resources\app\public"; Flags: onlyifdoesntexist recursesubdirs createallsubdirs skipifsourcedoesntexist
Source: "public\*.ico"; DestDir: "{app}\resources\app\public"; Flags: onlyifdoesntexist recursesubdirs createallsubdirs skipifsourcedoesntexist
Source: "public\*.bmp"; DestDir: "{app}\resources\app\public"; Flags: onlyifdoesntexist recursesubdirs createallsubdirs skipifsourcedoesntexist
Source: "public\*.avif"; DestDir: "{app}\resources\app\public"; Flags: onlyifdoesntexist recursesubdirs createallsubdirs skipifsourcedoesntexist
Source: "public\*.woff"; DestDir: "{app}\resources\app\public"; Flags: onlyifdoesntexist recursesubdirs createallsubdirs skipifsourcedoesntexist
Source: "public\*.woff2"; DestDir: "{app}\resources\app\public"; Flags: onlyifdoesntexist recursesubdirs createallsubdirs skipifsourcedoesntexist
Source: "public\*.ttf"; DestDir: "{app}\resources\app\public"; Flags: onlyifdoesntexist recursesubdirs createallsubdirs skipifsourcedoesntexist
Source: "public\*.otf"; DestDir: "{app}\resources\app\public"; Flags: onlyifdoesntexist recursesubdirs createallsubdirs skipifsourcedoesntexist
Source: "src\*"; DestDir: "{app}\resources\app\src"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "vendor\*"; DestDir: "{app}\resources\app\vendor"; Flags: ignoreversion recursesubdirs createallsubdirs skipifsourcedoesntexist

[Run]
Filename: "{code:ResolveInstalledExe}"; Description: "Abrir o PDV Atualizado"; Flags: nowait postinstall skipifsilent

[Code]
function SetEnvironmentVariable(Name, Value: String): Boolean;
  external 'SetEnvironmentVariableW@kernel32.dll stdcall';
function DeleteEnvironmentVariable(Name: String; Value: Integer): Boolean;
  external 'SetEnvironmentVariableW@kernel32.dll stdcall';

function ResolveInstalledExe(Param: String): String;
begin
  if FileExists(ExpandConstant('{app}\PDVSimplesPhystems.exe')) then
    Result := ExpandConstant('{app}\PDVSimplesPhystems.exe')
  else
    Result := ExpandConstant('{app}\DaniCristinaPDV.exe');
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  PreviousMode: String;
  InstalledExe: String;
  ExitCode: Integer;
begin
  Result := '';
  InstalledExe := ResolveInstalledExe('');
  if not FileExists(InstalledExe) then begin
    Result := 'Selecione a pasta de uma instalação existente do PDV.';
    Exit;
  end;
  try
    ExtractTemporaryFile('preserve_customization.cjs');
    PreviousMode := GetEnv('ELECTRON_RUN_AS_NODE');
    if not SetEnvironmentVariable('ELECTRON_RUN_AS_NODE', '1') then begin
      Result := 'Não foi possível preparar a preservação da personalização.';
      Exit;
    end;
    try
      if not Exec(InstalledExe,
        '"' + ExpandConstant('{tmp}\preserve_customization.cjs') + '" "' + ExpandConstant('{app}') + '"',
        ExpandConstant('{app}'), SW_HIDE, ewWaitUntilTerminated, ExitCode) then
        Result := 'Não foi possível ler as configurações existentes. Nenhum arquivo foi atualizado.'
      else if ExitCode <> 0 then
        Result := 'Não foi possível preservar a personalização. Feche o PDV e confira a pasta selecionada. Nenhum arquivo foi atualizado.';
    finally
      if PreviousMode = '' then
        DeleteEnvironmentVariable('ELECTRON_RUN_AS_NODE', 0)
      else
        SetEnvironmentVariable('ELECTRON_RUN_AS_NODE', PreviousMode);
    end;
  except
    Result := GetExceptionMessage;
  end;
end;

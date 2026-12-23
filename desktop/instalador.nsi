; Instalador do WM Engenharia (por usuário, sem precisar de administrador)
Unicode true
!define APP "WM Engenharia"
!define VERSAO "1.0.10"
Name "${APP}"
OutFile "dist\WM-Engenharia-Instalador-${VERSAO}.exe"
InstallDir "$LOCALAPPDATA\Programs\WM Engenharia"
RequestExecutionLevel user
SetCompressor /SOLID lzma
Icon "icone.ico"
UninstallIcon "icone.ico"
BrandingText "WM Engenharia Integrada"
VIProductVersion "1.0.10.0"
VIAddVersionKey "ProductName" "${APP}"
VIAddVersionKey "CompanyName" "WM Engenharia Integrada"
VIAddVersionKey "FileDescription" "Instalador do WM Engenharia"
VIAddVersionKey "FileVersion" "${VERSAO}"
VIAddVersionKey "LegalCopyright" "WM Engenharia Integrada"
!include "MUI2.nsh"
!define MUI_ICON "icone.ico"
!define MUI_UNICON "icone.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\WM Engenharia.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Abrir o WM Engenharia agora"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "PortugueseBR"

Section "Instalar"
  ; fecha o WM se estiver aberto (atualização)
  nsExec::Exec 'taskkill /F /IM "WM Engenharia.exe"'
  Sleep 800
  SetOutPath "$INSTDIR"
  File /r "dist\win-unpacked\*.*"
  CreateShortCut "$DESKTOP\${APP}.lnk" "$INSTDIR\WM Engenharia.exe" "" "$INSTDIR\WM Engenharia.exe" 0
  CreateShortCut "$SMPROGRAMS\${APP}.lnk" "$INSTDIR\WM Engenharia.exe" "" "$INSTDIR\WM Engenharia.exe" 0
  WriteUninstaller "$INSTDIR\Desinstalar.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\WMEngenharia" "DisplayName" "${APP}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\WMEngenharia" "DisplayIcon" "$INSTDIR\WM Engenharia.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\WMEngenharia" "DisplayVersion" "${VERSAO}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\WMEngenharia" "Publisher" "WM Engenharia Integrada"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\WMEngenharia" "UninstallString" '"$INSTDIR\Desinstalar.exe"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\WMEngenharia" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\WMEngenharia" "NoRepair" 1
SectionEnd

Section "Uninstall"
  nsExec::Exec 'taskkill /F /IM "WM Engenharia.exe"'
  Sleep 800
  Delete "$DESKTOP\${APP}.lnk"
  Delete "$SMPROGRAMS\${APP}.lnk"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "br.com.wmengenhariaintegrada.sistema"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\WMEngenharia"
  RMDir /r "$INSTDIR"
SectionEnd

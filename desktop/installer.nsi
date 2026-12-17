Unicode true
!include "MUI2.nsh"
!include "x64.nsh"

Name "Warraq"
OutFile "dist\Warraq-Setup-x64.exe"
InstallDir "$LOCALAPPDATA\Programs\Warraq"
RequestExecutionLevel user
SetCompressor /SOLID zlib
!define MUI_ICON "dist\warraq.ico"
!define MUI_UNICON "dist\warraq.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\Warraq.exe"
!define MUI_FINISHPAGE_RUN_NOTCHECKED
!define MUI_WELCOMEPAGE_TEXT "Installs the Warraq preview for your Windows account. Your local books and backups are stored separately and not removed by the uninstaller."
VIProductVersion "${WARRAQ_VERSION}.0"
VIAddVersionKey "ProductName" "Warraq"
VIAddVersionKey "FileDescription" "Warraq desktop preview installer"
VIAddVersionKey "LegalCopyright" "Warraq; components retain their notices"
VIAddVersionKey "FileVersion" "${WARRAQ_VERSION}"
VIAddVersionKey "ProductVersion" "${WARRAQ_VERSION}"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function .onInit
  SetShellVarContext current
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "This preview requires 64-bit Windows."
    Abort
  ${EndIf}
  ; Keep installation and uninstallation constrained to a known directory.
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\Warraq"
FunctionEnd

Section "Warraq"
  SetOutPath "$INSTDIR"
  File /r "dist\windows\Warraq-win32-x64\*"
  WriteUninstaller "$INSTDIR\Uninstall Warraq.exe"
  CreateShortcut "$SMPROGRAMS\Warraq.lnk" "$INSTDIR\Warraq.exe" "" "$INSTDIR\Warraq.ico"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Warraq" "DisplayName" "Warraq"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Warraq" "DisplayVersion" "${WARRAQ_VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Warraq" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Warraq" "UninstallString" '$\"$INSTDIR\Uninstall Warraq.exe$\"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Warraq" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Warraq" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  ; Generated from the package file list. Never remove folders recursively or touch book data.
  !include "dist\uninstall-files.nsh"
  Delete "$INSTDIR\Uninstall Warraq.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\Warraq.lnk"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Warraq"
SectionEnd

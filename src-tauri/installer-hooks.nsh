; Tauri includes this file before its application defines and variables.
; Emit the functions at the finish-page hook, after the declarations.
!define MUI_CUSTOMFUNCTION_GUIINIT PixelChooseUpdate
Var PixelInteractiveUpdate
Var PixelHasInstall

!macro NSIS_HOOK_PREFINISHPAGE
  Function PixelDetectUpdate
    StrCpy $PixelHasInstall 0
    ReadRegStr $0 SHCTX "${UNINSTKEY}" "UninstallString"
    ${If} $0 == ""
      Return
    ${EndIf}
    ReadRegStr $1 SHCTX "${UNINSTKEY}" "Publisher"
    ReadRegStr $2 SHCTX "${UNINSTKEY}" "MainBinaryName"
    ReadRegStr $3 SHCTX "${UNINSTKEY}" "InstallLocation"
    ReadRegStr $ExistingVersion SHCTX "${UNINSTKEY}" "DisplayVersion"
    ${If} $1 != "${MANUFACTURER}"
    ${OrIf} $2 != "${MAINBINARYNAME}.exe"
    ${OrIf} $3 != '"$INSTDIR"'
    ${OrIf} $0 != '"$INSTDIR\uninstall.exe"'
    ${OrIf} $ExistingVersion == ""
      MessageBox MB_ICONSTOP "安装信息与目标位置不一致。请核对原安装目录，避免覆盖其他程序。" /SD IDOK
      SetErrorLevel 2
      Quit
    ${EndIf}
    nsis_tauri_utils::SemverCompare "${VERSION}" $ExistingVersion
    Pop $VersionCompareResult
    ${If} $VersionCompareResult != 1
    ${AndIf} $VersionCompareResult != 0
      MessageBox MB_ICONSTOP "已安装版本 $ExistingVersion 较新或无法识别，本次安装已停止。" /SD IDOK
      SetErrorLevel 2
      Quit
    ${EndIf}
    StrCpy $PixelHasInstall 1
    StrCpy $UpdateMode 1
  FunctionEnd

  Function PixelChooseUpdate
    Call PixelDetectUpdate
    ${If} $PixelHasInstall != 1
    ${OrIf} $PassiveMode = 1
      Return
    ${EndIf}
    ${If} $VersionCompareResult = 1
      StrCpy $1 "发现已安装的 Pixel Studio $ExistingVersion，是否更新至 ${VERSION}？"
    ${Else}
      StrCpy $1 "已安装 Pixel Studio ${VERSION}，是否修复此版本？"
    ${EndIf}
    MessageBox MB_YESNO|MB_ICONQUESTION "$1$\r$\n$\r$\n安装位置：$INSTDIR$\r$\n将保留项目、本地草稿、素材库和设置。请先保存工作并退出软件。" IDYES confirmed
    SetErrorLevel 1
    Quit
    confirmed:
    ; Skip the template's uninstall choice and directory picker. Keep its
    ; progress window and use a single completion message instead of setup pages.
    StrCpy $PixelInteractiveUpdate 1
    StrCpy $PassiveMode 1
  FunctionEnd
!macroend

!macro NSIS_HOOK_PREINSTALL
  Call PixelDetectUpdate
  ; Check write access without truncation. Never force-close an editor
  ; with unsaved work from a silent upgrade.
  pixel_check:
  IfFileExists "$INSTDIR\${MAINBINARYNAME}.exe" 0 pixel_ready
  System::Call 'kernel32::CreateFileW(w "$INSTDIR\${MAINBINARYNAME}.exe", i 0x40000000, i 0, p 0, i 3, i 0, p 0) p .r0'
  ${If} $0 = -1
    ${If} $PixelInteractiveUpdate = 1
    ${OrIf} $PassiveMode != 1
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "程序正在使用或不能写入。请保存工作、退出 Pixel Studio 并检查目录权限，然后重试。" /SD IDCANCEL IDRETRY pixel_check
    ${EndIf}
    SetErrorLevel 2
    Abort
  ${EndIf}
  System::Call 'kernel32::CloseHandle(p r0)'
  pixel_ready:
!macroend


!macro NSIS_HOOK_POSTINSTALL
  ${If} $PixelInteractiveUpdate = 1
    MessageBox MB_ICONINFORMATION|MB_OK "Pixel Studio ${VERSION} 已安装完成。$\r$\n可从原来的快捷方式或安装目录打开软件。"
  ${EndIf}
!macroend

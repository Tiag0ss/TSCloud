!macro customInstall
  IfFileExists "$PROGRAMFILES64\WinFsp\bin\winfsp-x64.dll" winfsp_done
  IfFileExists "$INSTDIR\resources\winfsp.msi" 0 winfsp_done
  ExecWait 'msiexec /i "$INSTDIR\resources\winfsp.msi" /passive /norestart'
  winfsp_done:
!macroend

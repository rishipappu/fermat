; Fermat's own look for the Windows installer and uninstaller, and the removal of older versions.
; electron-builder includes this file in both. It builds them separately: BUILD_UNINSTALLER is set for the uninstaller.

!include LogicLib.nsh
!include WinMessages.nsh
!include nsDialogs.nsh

ManifestDPIAware true
AutoCloseWindow true

!define ART "${BUILD_RESOURCES_DIR}\installer"
!define RAIL_COLOR 0x00291364 ; #641329, written as Windows wants it: blue, green, red
!define ACCENT "8C1A3A"
!define INK "26111A"
!define SOFT "6D5059"

!ifdef BUILD_UNINSTALLER
  !define UN "un."
  !define MUI_CUSTOMFUNCTION_UNGUIINIT un.fermatWindow
!else
  !define UN ""
  !define MUI_CUSTOMFUNCTION_GUIINIT fermatWindow
!endif

Var dpi
Var art
Var titleFont
Var textFont
Var buttonFont
Var buttonImage
Var page

; ---- .flab files ----

; Windows knows .flab as a file type of its own: a ProgID with a name, an icon and the command that opens it, and the
; extension that points to it. Fermat is also listed under "Open with" and in Windows Settings, under Default apps.
!define LAB_TYPE "Fermat.Lab.1"
!define CLASSES "Software\Classes"
!define CAPABILITIES "Software\Fermat\Capabilities"

!macro TellWindows
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro AddLabType
  WriteRegStr SHELL_CONTEXT "${CLASSES}\${LAB_TYPE}" "" "Fermat lab"
  WriteRegStr SHELL_CONTEXT "${CLASSES}\${LAB_TYPE}" "AppUserModelID" "${APP_ID}"
  WriteRegStr SHELL_CONTEXT "${CLASSES}\${LAB_TYPE}\DefaultIcon" "" "$INSTDIR\resources\flab.ico"
  WriteRegStr SHELL_CONTEXT "${CLASSES}\${LAB_TYPE}\shell" "" "open"
  WriteRegStr SHELL_CONTEXT "${CLASSES}\${LAB_TYPE}\shell\open" "FriendlyAppName" "${PRODUCT_NAME}"
  WriteRegStr SHELL_CONTEXT "${CLASSES}\${LAB_TYPE}\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'

  WriteRegStr SHELL_CONTEXT "${CLASSES}\.flab" "" "${LAB_TYPE}"
  WriteRegStr SHELL_CONTEXT "${CLASSES}\.flab" "Content Type" "application/x-fermat-lab"
  WriteRegStr SHELL_CONTEXT "${CLASSES}\.flab" "PerceivedType" "document"
  WriteRegNone SHELL_CONTEXT "${CLASSES}\.flab\OpenWithProgids" "${LAB_TYPE}"

  WriteRegStr SHELL_CONTEXT "${CLASSES}\Applications\${APP_EXECUTABLE_FILENAME}" "FriendlyAppName" "${PRODUCT_NAME}"
  WriteRegStr SHELL_CONTEXT "${CLASSES}\Applications\${APP_EXECUTABLE_FILENAME}\SupportedTypes" ".flab" ""
  WriteRegStr SHELL_CONTEXT "${CLASSES}\Applications\${APP_EXECUTABLE_FILENAME}\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'

  WriteRegStr SHELL_CONTEXT "${CAPABILITIES}" "ApplicationName" "${PRODUCT_NAME}"
  WriteRegStr SHELL_CONTEXT "${CAPABILITIES}" "ApplicationDescription" "Read math textbooks and work through their problems"
  WriteRegStr SHELL_CONTEXT "${CAPABILITIES}\FileAssociations" ".flab" "${LAB_TYPE}"
  WriteRegStr SHELL_CONTEXT "Software\RegisteredApplications" "${PRODUCT_NAME}" "${CAPABILITIES}"
  !insertmacro TellWindows
!macroend

; The extension itself keeps pointing to the ProgID, as Microsoft asks. Windows ignores that once the ProgID is gone.
!macro RemoveLabType
  DeleteRegKey SHELL_CONTEXT "${CLASSES}\${LAB_TYPE}"
  DeleteRegValue SHELL_CONTEXT "${CLASSES}\.flab\OpenWithProgids" "${LAB_TYPE}"
  DeleteRegKey /ifempty SHELL_CONTEXT "${CLASSES}\.flab\OpenWithProgids"
  DeleteRegKey SHELL_CONTEXT "${CLASSES}\Applications\${APP_EXECUTABLE_FILENAME}"
  DeleteRegValue SHELL_CONTEXT "Software\RegisteredApplications" "${PRODUCT_NAME}"
  DeleteRegKey SHELL_CONTEXT "${CAPABILITIES}"
  DeleteRegKey /ifempty SHELL_CONTEXT "Software\Fermat"
  !insertmacro TellWindows
!macroend

; ---- drawing ----

; Sizes are written for a normal screen, and grow with the screen's scale.
!macro Px OUT SIZE
  IntOp ${OUT} ${SIZE} * $dpi
  IntOp ${OUT} ${OUT} / 96
!macroend
!define Px "!insertmacro Px"

!macro Place X Y W H
  ${Px} $1 ${X}
  ${Px} $2 ${Y}
  ${Px} $3 ${W}
  ${Px} $4 ${H}
!macroend

; adds a control to the page, and leaves it in $0
!macro Add KIND X Y W H FONT COLOR TEXT
  !insertmacro Place ${X} ${Y} ${W} ${H}
  ${NSD_Create${KIND}} $1 $2 $3 $4 "${TEXT}"
  Pop $0
  SendMessage $0 ${WM_SETFONT} ${FONT} 1
  SetCtlColors $0 "${COLOR}" "FFFFFF"
!macroend
!define Add "!insertmacro Add"

; the page's main button: a drawn shape with a real, focusable button on top of it
!macro MainButton TEXT CLICKED
  !insertmacro Place 32 326 148 42
  ${NSD_CreateBitmap} $1 $2 $3 $4 ""
  Pop $0
  SendMessage $0 ${STM_SETIMAGE} ${IMAGE_BITMAP} $buttonImage
  ${NSD_OnClick} $0 ${CLICKED}
  ; links are always drawn from the left, so center it by measuring the words
  !insertmacro Place 32 336 148 22
  StrLen $6 "${TEXT}"
  System::Call 'user32::GetDC(p $page) p .r7'
  System::Call 'gdi32::SelectObject(p r7, p $buttonFont) p .r8'
  System::Call '*(i 0, i 0) p .r9'
  System::Call 'gdi32::GetTextExtentPoint32(p r7, t "${TEXT}", i r6, p r9)'
  System::Call '*$9(i .r5)'
  System::Free $9
  System::Call 'gdi32::SelectObject(p r7, p r8)'
  System::Call 'user32::ReleaseDC(p $page, p r7)'
  IntOp $3 $3 - $5
  IntOp $3 $3 / 2
  IntOp $1 $1 + $3
  IntOp $1 $1 - 1
  IntOp $5 $5 + 4
  ${NSD_CreateLink} $1 $2 $5 $4 "${TEXT}"
  Pop $0
  SendMessage $0 ${WM_SETFONT} $buttonFont 1
  SetCtlColors $0 "FFFFFF" "${ACCENT}"
  ${NSD_OnClick} $0 ${CLICKED}
  ; in front of the shape
  System::Call 'user32::SetWindowPos(p r0, p 0, i 0, i 0, i 0, i 0, i 0x13)'
!macroend
!define MainButton "!insertmacro MainButton"

; adds a page. Closing the window is turned off while files are copied, so each page turns it on again.
!macro NewPage
  GetDlgItem $0 $HWNDPARENT 2
  EnableWindow $0 1
  nsDialogs::Create 1018
  Pop $page
  SetCtlColors $page "" "FFFFFF"
!macroend

!macro HideItem ID
  GetDlgItem $0 $HWNDPARENT ${ID}
  ShowWindow $0 ${SW_HIDE}
!macroend

; every new page shows these buttons again, so they are also moved out of the window, where no click can reach them
!macro HideButton ID
  !insertmacro HideItem ${ID}
  System::Call 'user32::SetWindowPos(p r0, p 0, i -2000, i -2000, i 0, i 0, i 0x15)'
!macroend

Function ${UN}fermatWindow
  System::Call 'user32::GetDC(p 0) p .r1'
  System::Call 'gdi32::GetDeviceCaps(p r1, i 88) i .s'
  Pop $dpi
  System::Call 'user32::ReleaseDC(p 0, p r1)'

  ; the drawing made for the nearest scale at or above this one
  ${If} $dpi <= 96
    StrCpy $art 96
  ${ElseIf} $dpi <= 120
    StrCpy $art 120
  ${ElseIf} $dpi <= 144
    StrCpy $art 144
  ${Else}
    StrCpy $art 192
  ${EndIf}
  InitPluginsDir
  File "/oname=$PLUGINSDIR\rail-96.bmp" "${ART}\rail-96.bmp"
  File "/oname=$PLUGINSDIR\rail-120.bmp" "${ART}\rail-120.bmp"
  File "/oname=$PLUGINSDIR\rail-144.bmp" "${ART}\rail-144.bmp"
  File "/oname=$PLUGINSDIR\rail-192.bmp" "${ART}\rail-192.bmp"
  File "/oname=$PLUGINSDIR\button-96.bmp" "${ART}\button-96.bmp"
  File "/oname=$PLUGINSDIR\button-120.bmp" "${ART}\button-120.bmp"
  File "/oname=$PLUGINSDIR\button-144.bmp" "${ART}\button-144.bmp"
  File "/oname=$PLUGINSDIR\button-192.bmp" "${ART}\button-192.bmp"

  ; the fonts are only loaded for this window, not installed
  File "/oname=$PLUGINSDIR\title.ttf" "${ART}\fonts\title.ttf"
  File "/oname=$PLUGINSDIR\text.ttf" "${ART}\fonts\text.ttf"
  File "/oname=$PLUGINSDIR\button.ttf" "${ART}\fonts\button.ttf"
  System::Call 'gdi32::AddFontResourceEx(t "$PLUGINSDIR\title.ttf", i 0x10, p 0)'
  System::Call 'gdi32::AddFontResourceEx(t "$PLUGINSDIR\text.ttf", i 0x10, p 0)'
  System::Call 'gdi32::AddFontResourceEx(t "$PLUGINSDIR\button.ttf", i 0x10, p 0)'
  CreateFont $titleFont "Fermat Title" 21
  CreateFont $textFont "Fermat Text" 11
  CreateFont $buttonFont "Fermat Button" 11

  ; hide the standard frame: buttons, header, lines and branding text. Enter and Escape still work.
  !insertmacro HideButton 1
  !insertmacro HideButton 2
  !insertmacro HideButton 3
  !insertmacro HideItem 1028
  !insertmacro HideItem 1034
  !insertmacro HideItem 1035
  !insertmacro HideItem 1036
  !insertmacro HideItem 1037
  !insertmacro HideItem 1038
  !insertmacro HideItem 1039
  !insertmacro HideItem 1045
  !insertmacro HideItem 1256
  SetCtlColors $HWNDPARENT "" "FFFFFF"

  ; size the window around a 640 by 400 page, in the middle of the screen
  ${Px} $3 640
  ${Px} $4 400
  System::Call '*(i 0, i 0, i r3, i r4) p .r5'
  System::Call 'user32::GetWindowLong(p $HWNDPARENT, i -16) i .r6'
  System::Call 'user32::AdjustWindowRect(p r5, i r6, i 0)'
  System::Call '*$5(i .r1, i .r2, i .r3, i .r4)'
  System::Free $5
  IntOp $3 $3 - $1
  IntOp $4 $4 - $2
  System::Call 'user32::GetSystemMetrics(i 0) i .r1'
  System::Call 'user32::GetSystemMetrics(i 1) i .r2'
  IntOp $1 $1 - $3
  IntOp $1 $1 / 2
  IntOp $2 $2 - $4
  IntOp $2 $2 / 2
  System::Call 'user32::SetWindowPos(p $HWNDPARENT, p 0, i r1, i r2, i r3, i r4, i 0x14)'

  ; pages go to the right of the picture
  GetDlgItem $0 $HWNDPARENT 1018
  !insertmacro Place 208 0 432 400
  System::Call 'user32::SetWindowPos(p r0, p 0, i r1, i r2, i r3, i r4, i 0x14)'

  !insertmacro Place 0 0 208 400
  System::Call 'user32::CreateWindowEx(i 0, t "STATIC", t "", i 0x5400000E, i r1, i r2, i r3, i r4, p $HWNDPARENT, p 0, p 0, p 0) p .r0'
  System::Call 'user32::LoadImage(p 0, t "$PLUGINSDIR\rail-$art.bmp", i 0, i r3, i r4, i 0x10) p .r1'
  SendMessage $0 ${STM_SETIMAGE} ${IMAGE_BITMAP} $1
  !insertmacro Place 0 0 148 42
  System::Call 'user32::LoadImage(p 0, t "$PLUGINSDIR\button-$art.bmp", i 0, i r3, i r4, i 0x10) p .r1'
  StrCpy $buttonImage $1

  ; Windows 11 can color the title bar. Older versions ignore this.
  System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 35, *i ${RAIL_COLOR}, i 4)'
  System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 36, *i 0x00FFFFFF, i 4)'
FunctionEnd

Function ${UN}nextPage
  Pop $0
  SendMessage $HWNDPARENT 0x408 1 0
FunctionEnd

!macro ProgressText Y H FONT COLOR WORDS
  !insertmacro Place 32 ${Y} 368 ${H}
  System::Call 'user32::CreateWindowEx(i 0, t "STATIC", t "${WORDS}", i 0x50000000, i r1, i r2, i r3, i r4, p $page, p 0, p 0, p 0) p .r0'
  SendMessage $0 ${WM_SETFONT} ${FONT} 1
  SetCtlColors $0 "${COLOR}" "FFFFFF"
!macroend

; the standard progress page, with its bar and text moved and recolored
!macro DressProgress TITLE TEXT
  FindWindow $page "#32770" "" $HWNDPARENT
  !insertmacro Place 208 0 432 400
  System::Call 'user32::SetWindowPos(p $page, p 0, i r1, i r2, i r3, i r4, i 0x14)'
  SetCtlColors $page "" "FFFFFF"
  !insertmacro ProgressText 112 40 $titleFont "${INK}" "${TITLE}"
  !insertmacro ProgressText 158 44 $textFont "${SOFT}" "${TEXT}"
  GetDlgItem $0 $page 1006
  ShowWindow $0 ${SW_HIDE}
  GetDlgItem $0 $page 1016
  ShowWindow $0 ${SW_HIDE}
  GetDlgItem $0 $page 1027
  ShowWindow $0 ${SW_HIDE}
  GetDlgItem $0 $page 1004
  !insertmacro Place 32 214 368 8
  System::Call 'uxtheme::SetWindowTheme(p r0, w " ", w " ")'
  System::Call 'user32::SetWindowLong(p r0, i -20, i 0)'
  System::Call 'user32::SetWindowLong(p r0, i -16, i 0x50000001)'
  System::Call 'user32::SetWindowPos(p r0, p 0, i r1, i r2, i r3, i r4, i 0x34)'
  SendMessage $0 0x409 0 0x003A1A8C ; bar: #8c1a3a
  SendMessage $0 0x2001 0 0x00E3DCF3 ; behind it: #f3dce3
!macroend

; ---- installer ----

!ifndef BUILD_UNINSTALLER
  Var oldVersion
  Var oldForEveryone
  Var oldRemains
  Var heading
  Var details
  Var action
  Var asksBooks
  Var booksDir
  Var asksLabs
  Var labsDir
  Var labsChosen
  Var foldersNote

  !macro customInit
    ReadRegStr $oldForEveryone HKLM "${UNINSTALL_REGISTRY_KEY}" UninstallString
  !macroend

  ; Fermat is installed for the person using it, so nobody is asked who it is for.
  !macro customInstallMode
    StrCpy $isForceCurrentInstall "1"
  !macroend

  ; a folder and a link to change it
  !macro FolderRow Y WORDS DIR TEXTVAR CLICKED
    !define /math Y2 ${Y} + 20
    !define /math Y3 ${Y} + 44
    ${Add} Label 32 ${Y} 368 20 $textFont "${SOFT}" "${WORDS}"
    ${Add} Label 32 ${Y2} 368 22 $textFont "${INK}" "${DIR}"
    StrCpy ${TEXTVAR} $0
    ${NSD_AddStyle} $0 0x8000 ; shortens a long path in the middle
    ${Add} Link 31 ${Y3} 180 22 $textFont "${ACCENT}" "Choose another folder"
    ${NSD_OnClick} $0 ${CLICKED}
    !undef Y2
    !undef Y3
  !macroend
  !macro BooksRow Y
    !insertmacro FolderRow ${Y} "Your textbooks will be kept in" "$booksDir" $booksText chooseBooks
  !macroend
  !macro LabsRow Y
    !insertmacro FolderRow ${Y} "Your labs will be kept in" "$labsDir" $labsText chooseLabs
  !macroend

  !macro customPageAfterChangeDir
    Var folderText
    Var booksText
    Var labsText

    ; Fermat remembers its books folder, so only someone who has not chosen one yet is asked
    Function findBooks
      StrCpy $asksBooks "1"
      ClearErrors
      FileOpen $1 "$APPDATA\${PRODUCT_FILENAME}\textbooks.json" r
      ${IfNot} ${Errors}
        FileRead $1 $2
        FileRead $1 $2
        FileClose $1
        StrCpy $2 $2 11
        ${If} $2 == '  "root": "'
          StrCpy $asksBooks "0"
        ${EndIf}
      ${EndIf}
      ClearErrors
    FunctionEnd

    ; the same for the labs folder, which Fermat writes down in a file of its own
    Function findLabs
      StrCpy $asksLabs "1"
      ${If} ${FileExists} "$APPDATA\${PRODUCT_FILENAME}\labs.json"
        StrCpy $asksLabs "0"
      ${EndIf}
    FunctionEnd

    ; leaves 1 in $1 when the folder in $1 is the one in $2 or inside it
    Function isInside
      StrLen $3 "$2\"
      StrCpy $4 "$1\" $3
      StrCpy $1 "0"
      ${If} $4 == "$2\"
        StrCpy $1 "1"
      ${EndIf}
    FunctionEnd

    ; updating and removing Fermat empties the program's own folder, so nothing else is kept there
    Function booksInProgram
      StrCpy $1 $booksDir
      StrCpy $2 $INSTDIR
      Call isInside
    FunctionEnd

    ; labs go beside the books, until someone chooses another place
    Function suggestLabs
      ${If} $labsChosen == "1"
        Return
      ${EndIf}
      StrCpy $labsDir "$DOCUMENTS\Fermat Labs"
      ${If} $asksBooks == "1"
        ${GetParent} "$booksDir" $1
        ${If} $1 != ""
          StrCpy $labsDir "$1\Fermat Labs"
        ${EndIf}
      ${EndIf}
      StrCpy $1 $labsDir
      StrCpy $2 $INSTDIR
      Call isInside
      ${If} $1 == "1"
        StrCpy $labsDir "$DOCUMENTS\Fermat Labs"
      ${EndIf}
    FunctionEnd

    ; a folder that holds much more than one kind of thing gets a folder for it, named in $1, as in src/library.js and
    ; src/labs.js. The chosen folder is in $0
    Function ownFolder
      StrLen $2 $0
      ${If} $2 <= 3
        StrCpy $2 $0 1 -1
        ${If} $2 == "\"
          StrCpy $0 $0 -1
        ${EndIf}
        StrCpy $0 "$0\$1"
      ${ElseIf} $0 == $DOCUMENTS
      ${OrIf} $0 == $DESKTOP
      ${OrIf} $0 == $PROFILE
      ${OrIf} $0 == "$PROFILE\Downloads"
        StrCpy $0 "$0\$1"
      ${EndIf}
    FunctionEnd

    Function startPage
      ${If} ${isUpdated}
        Abort
      ${EndIf}
      ReadRegStr $oldVersion HKCU "${UNINSTALL_REGISTRY_KEY}" DisplayVersion
      ${If} $oldVersion == ""
        ReadRegStr $oldVersion HKLM "${UNINSTALL_REGISTRY_KEY}" DisplayVersion
      ${EndIf}

      ${If} $oldVersion == ""
        StrCpy $heading "Install Fermat"
        StrCpy $details "Read your math textbooks, and ask about any part of the page."
        StrCpy $action "Install"
      ${ElseIf} $oldVersion == "${VERSION}"
        StrCpy $heading "Reinstall Fermat"
        StrCpy $details "Version ${VERSION} is already on this computer. Your notes, books, labs, settings and API keys will stay."
        StrCpy $action "Reinstall"
      ${Else}
        StrCpy $heading "Update Fermat"
        StrCpy $details "Version ${VERSION} will replace version $oldVersion. Your notes, books, labs, settings and API keys will stay."
        StrCpy $action "Update"
      ${EndIf}
      ${If} $oldForEveryone != ""
      ${AndIf} $installMode != "all"
        StrCpy $details "$details$\r$\n$\r$\nWindows will ask for permission, because the older version was installed for everyone on this computer."
      ${EndIf}

      !insertmacro NewPage
      ${Add} Label 32 72 368 40 $titleFont "${INK}" "$heading"
      ${Add} Label 32 118 368 120 $textFont "${SOFT}" "$details"
      ${If} $oldVersion == ""
        ${Add} Label 32 196 368 20 $textFont "${SOFT}" "It will be installed in"
        ${Add} Label 32 216 368 22 $textFont "${INK}" "$INSTDIR"
        StrCpy $folderText $0
        ${NSD_AddStyle} $0 0x8000 ; shortens a long path in the middle
        ${Add} Link 31 242 180 22 $textFont "${ACCENT}" "Choose another folder"
        ${NSD_OnClick} $0 chooseFolder
      ${EndIf}
      Call findBooks
      Call findLabs
      ${If} $asksBooks == "1"
      ${OrIf} $asksLabs == "1"
        ${MainButton} "Next" nextPage
      ${Else}
        ${MainButton} "$action" nextPage
      ${EndIf}
      nsDialogs::Show
    FunctionEnd

    Function chooseFolder
      Pop $0
      nsDialogs::SelectFolderDialog "Choose where to install Fermat" "$INSTDIR"
      Pop $0
      ${If} $0 == error
        Return
      ${EndIf}
      ; always a folder of its own, because updating and removing Fermat empties it
      ${GetFileName} "$0" $1
      ${If} $1 != "${APP_FILENAME}"
      ${AndIf} $1 != "${PRODUCT_FILENAME}"
        StrCpy $1 $0 1 -1
        ${If} $1 == "\"
          StrCpy $0 $0 -1
        ${EndIf}
        StrCpy $0 "$0\${PRODUCT_FILENAME}"
      ${EndIf}
      StrCpy $INSTDIR $0
      ${NSD_SetText} $folderText "$INSTDIR"
    FunctionEnd

    Function foldersPage
      ${If} ${isUpdated}
        Abort
      ${EndIf}
      ${If} $asksBooks != "1"
      ${AndIf} $asksLabs != "1"
        Abort
      ${EndIf}
      ${If} $booksDir == ""
        StrCpy $booksDir "$DOCUMENTS\Fermat"
      ${EndIf}
      Call booksInProgram
      ${If} $1 == "1"
        StrCpy $booksDir "$DOCUMENTS\Fermat textbooks"
      ${EndIf}
      Call suggestLabs

      !insertmacro NewPage
      ${If} $asksBooks == "1"
      ${AndIf} $asksLabs == "1"
        ${Add} Label 32 40 380 40 $titleFont "${INK}" "Where should your work go?"
        ${Add} Label 32 86 368 66 $textFont "${SOFT}" "Fermat keeps your textbooks in one folder and your labs in another. They stay there if you update or remove Fermat."
        !insertmacro BooksRow 160
        !insertmacro LabsRow 238
      ${ElseIf} $asksBooks == "1"
        ${Add} Label 32 72 380 40 $titleFont "${INK}" "Where should your books go?"
        ${Add} Label 32 118 368 70 $textFont "${SOFT}" "Your textbooks live in one folder. Each folder you make in Fermat is a real folder inside it."
        !insertmacro BooksRow 196
      ${Else}
        ${Add} Label 32 72 380 40 $titleFont "${INK}" "Where should your labs go?"
        ${Add} Label 32 118 368 70 $textFont "${SOFT}" "Fermat now has a Lab for homework, with graphs, a whiteboard and proofs. Each lab you save is a .flab file in one folder."
        !insertmacro LabsRow 196
      ${EndIf}
      ${Add} Link 200 336 80 22 $textFont "${ACCENT}" "Back"
      ${NSD_OnClick} $0 previousPage
      ${MainButton} "$action" nextPage
      nsDialogs::Show
    FunctionEnd

    Function previousPage
      Pop $0
      SendMessage $HWNDPARENT 0x408 -1 0
    FunctionEnd

    Function chooseBooks
      Pop $0
      nsDialogs::SelectFolderDialog "Choose where Fermat keeps your books" "$DOCUMENTS"
      Pop $0
      ${If} $0 == error
        Return
      ${EndIf}
      StrCpy $1 "Fermat"
      Call ownFolder
      Push $booksDir
      StrCpy $booksDir $0
      Call booksInProgram
      Pop $0
      ${If} $1 == "1"
        StrCpy $booksDir $0
        MessageBox MB_OK|MB_ICONEXCLAMATION "Fermat itself is installed in that folder, and it is emptied when Fermat is updated or removed. Choose another one for your books."
        Return
      ${EndIf}
      ${If} $labsChosen == "1"
        StrCpy $1 $labsDir
        StrCpy $2 $booksDir
        Call isInside
        ${If} $1 == "1"
          StrCpy $booksDir $0
          MessageBox MB_OK|MB_ICONEXCLAMATION "Your labs would be inside that folder. Choose another one for your books."
          Return
        ${EndIf}
      ${EndIf}
      ${NSD_SetText} $booksText "$booksDir"
      ${If} $asksLabs == "1"
        Call suggestLabs
        ${NSD_SetText} $labsText "$labsDir"
      ${EndIf}
    FunctionEnd

    Function chooseLabs
      Pop $0
      nsDialogs::SelectFolderDialog "Choose where Fermat keeps your labs" "$DOCUMENTS"
      Pop $0
      ${If} $0 == error
        Return
      ${EndIf}
      StrCpy $1 "Fermat Labs"
      Call ownFolder
      StrCpy $1 $0
      StrCpy $2 $INSTDIR
      Call isInside
      ${If} $1 == "1"
        MessageBox MB_OK|MB_ICONEXCLAMATION "Fermat itself is installed in that folder, and it is emptied when Fermat is updated or removed. Choose another one for your labs."
        Return
      ${EndIf}
      ${If} $asksBooks == "1"
        StrCpy $1 $0
        StrCpy $2 $booksDir
        Call isInside
        ${If} $1 == "1"
          MessageBox MB_OK|MB_ICONEXCLAMATION "Your textbooks are kept in that folder. Choose another one for your labs."
          Return
        ${EndIf}
      ${EndIf}
      StrCpy $labsDir $0
      StrCpy $labsChosen "1"
      ${NSD_SetText} $labsText "$labsDir"
    FunctionEnd

    Function dressProgress
      ${If} $oldVersion == ""
        !insertmacro DressProgress "Installing Fermat" "This usually takes less than a minute."
      ${Else}
        !insertmacro DressProgress "Updating Fermat" "The older version is being replaced. This usually takes less than a minute."
      ${EndIf}
    FunctionEnd

    Page custom startPage
    Page custom foldersPage
    !define MUI_PAGE_CUSTOMFUNCTION_SHOW dressProgress
  !macroend

  ; writes a folder's name to a file for the app. It was written when $1 and $2 are the same
  !macro KeepAnswer FILE DIR
    ClearErrors
    StrCpy $1 "0"
    StrCpy $2 "1"
    CreateDirectory "$APPDATA\${PRODUCT_FILENAME}"
    FileOpen $R0 "$APPDATA\${PRODUCT_FILENAME}\${FILE}" w
    ${IfNot} ${Errors}
      ; FileWriteUTF16LE writes nothing in the NSIS that electron-builder uses
      StrLen $1 ${DIR}
      IntOp $1 $1 * 2
      System::Call 'kernel32::WriteFile(p R0, w "${DIR}", i r1, *i .r2, p 0)'
      FileClose $R0
    ${EndIf}
    ClearErrors
  !macroend

  ; The installer already replaces a version installed for this person, wherever it is. This also removes one
  ; that was installed for everyone, so that two copies are never left.
  !macro customInstall
    !insertmacro AddLabType

    ; Fermat reads these when it starts, and only uses them while it has no such folder
    Push $R0
    ${If} $asksBooks == "1"
    ${AndIf} $booksDir != ""
      !insertmacro KeepAnswer "books-folder.txt" $booksDir
      ${If} $1 == $2
        StrCpy $foldersNote "$\r$\n$\r$\nYour books folder is $booksDir."
      ${EndIf}
    ${EndIf}
    ${If} $asksLabs == "1"
    ${AndIf} $labsDir != ""
      !insertmacro KeepAnswer "labs-folder.txt" $labsDir
      ${If} $1 == $2
        StrCpy $foldersNote "$foldersNote$\r$\n$\r$\nYour labs folder is $labsDir."
      ${EndIf}
    ${EndIf}
    Pop $R0

    ${If} $installMode != "all"
    ${AndIf} $oldForEveryone != ""
      Push $R0
      Push $R1
      !insertmacro GetInQuotes $R0 "$oldForEveryone"
      ReadRegStr $R1 HKLM "${INSTALL_REGISTRY_KEY}" InstallLocation
      ${If} $R1 == ""
        Push $R0
        Call GetFileParent
        Pop $R1
      ${EndIf}
      ${If} ${FileExists} "$R0"
        ; run from a copy, because the folder it is in is deleted
        !insertmacro copyFile "$R0" "$PLUGINSDIR\remove-old\uninstall.exe"
        ExecShellWait "runas" "$PLUGINSDIR\remove-old\uninstall.exe" "/S /KEEP_APP_DATA /allusers --updated _?=$R1"
      ${EndIf}
      ReadRegStr $R0 HKLM "${UNINSTALL_REGISTRY_KEY}" UninstallString
      ${If} $R0 != ""
        StrCpy $oldRemains "1"
      ${EndIf}
      ClearErrors
      Pop $R1
      Pop $R0
    ${EndIf}
  !macroend

  !macro customFinishPage
    Function finishPage
      ${If} ${isUpdated}
        Call openFermat
        Abort
      ${EndIf}
      !insertmacro NewPage
      ${Add} Label 32 72 368 40 $titleFont "${INK}" "Fermat is ready"
      ${If} $oldRemains == "1"
        ${Add} Label 32 118 368 110 $textFont "${SOFT}" "The older version installed for everyone is still here, because it was not given permission to be removed. You can remove it in Windows Settings, under Apps."
      ${ElseIf} $oldVersion == ""
        ${Add} Label 32 118 368 200 $textFont "${SOFT}" "You can open it from the Start menu or the desktop.$foldersNote"
      ${ElseIf} $oldVersion == "${VERSION}"
        ${Add} Label 32 118 368 200 $textFont "${SOFT}" "Version ${VERSION} is installed again, with your notes and settings as they were.$foldersNote"
      ${Else}
        ${Add} Label 32 118 368 200 $textFont "${SOFT}" "Version $oldVersion is gone and version ${VERSION} is in its place, with your notes and settings as they were.$foldersNote"
      ${EndIf}
      ${Add} Link 200 336 80 22 $textFont "${ACCENT}" "Close"
      ${NSD_OnClick} $0 nextPage
      ${MainButton} "Open Fermat" openAndClose
      nsDialogs::Show
    FunctionEnd

    Function openFermat
      ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" ""
    FunctionEnd

    Function openAndClose
      Pop $0
      HideWindow
      Call openFermat
      SendMessage $HWNDPARENT 0x408 1 0
    FunctionEnd

    Page custom finishPage
  !macroend
!endif

; ---- uninstaller ----

!ifdef BUILD_UNINSTALLER
  ; With a copy for this person and one for everyone, remove the one this uninstaller belongs to.
  !macro customUnInstall
    !insertmacro RemoveLabType
  !macroend

  !macro customUnInit
    ${If} $hasPerUserInstallation == "1"
    ${AndIf} $hasPerMachineInstallation == "1"
      ${If} $INSTDIR == $perMachineInstallationFolder
        StrCpy $hasPerUserInstallation "0"
      ${Else}
        StrCpy $hasPerMachineInstallation "0"
      ${EndIf}
    ${EndIf}
  !macroend

  !macro customUnWelcomePage
    Function un.startPage
      !insertmacro NewPage
      ${Add} Label 32 112 368 40 $titleFont "${INK}" "Remove Fermat"
      ${Add} Label 32 158 368 100 $textFont "${SOFT}" "Your textbooks and labs are not touched. Your notes, settings and API keys stay on this computer, in case you install Fermat again."
      ${Add} Link 200 336 80 22 $textFont "${ACCENT}" "Cancel"
      ${NSD_OnClick} $0 un.closeWindow
      ${MainButton} "Remove" un.nextPage
      nsDialogs::Show
    FunctionEnd

    Function un.dressProgress
      !insertmacro DressProgress "Removing Fermat" "This only takes a moment."
    FunctionEnd

    Function un.closeWindow
      Pop $0
      SendMessage $HWNDPARENT ${WM_CLOSE} 0 0
    FunctionEnd

    UninstPage custom un.startPage
    !define MUI_PAGE_CUSTOMFUNCTION_SHOW un.dressProgress
  !macroend

  !macro customUninstallPage
    Function un.finishPage
      !insertmacro NewPage
      ${Add} Label 32 112 368 40 $titleFont "${INK}" "Fermat is removed"
      ${Add} Label 32 158 368 100 $textFont "${SOFT}" "Your notes and settings will be here if you install it again."
      ${MainButton} "Close" un.nextPage
      nsDialogs::Show
    FunctionEnd

    ; the standard last page always follows this one, and is skipped
    Function un.skipPage
      Abort
    FunctionEnd

    UninstPage custom un.finishPage
    !define MUI_PAGE_CUSTOMFUNCTION_PRE un.skipPage
  !macroend
!endif

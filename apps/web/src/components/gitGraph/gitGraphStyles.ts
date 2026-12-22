/** Lucide icons, as the rest of T3 Code draws them, for buttons the extension fills with its own. */
const icon = (shapes: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${shapes}</svg>`,
  )}")`;

const BUTTON_ICONS = {
  "#findBtn": icon('<path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/>'),
  "#terminalBtn": icon(
    '<path d="m7 11 2-2-2-2"/><path d="M11 13h4"/><rect width="18" height="18" x="3" y="3" rx="2"/>',
  ),
  "#settingsBtn": icon(
    '<path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"/><circle cx="12" cy="12" r="3"/>',
  ),
  "#fetchBtn": icon(
    '<path d="M12 13v8l-4-4"/><path d="m12 21 4-4"/><path d="M4.393 15.269A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.436 8.284"/>',
  ),
  "#refreshBtn": icon(
    '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  ),
  "#cdvClose": icon('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'),
  "#cdvCodeReview": icon(
    '<path d="m18 16 4-4-4-4"/><path d="m6 8-4 4 4 4"/><path d="m14.5 4-5 16"/>',
  ),
  "#cdvFileViewTypeTree": icon(
    '<path d="M8 5h13"/><path d="M13 12h8"/><path d="M13 19h8"/><path d="M3 10a2 2 0 0 0 2 2h3"/><path d="M3 5v12a2 2 0 0 0 2 2h3"/>',
  ),
  "#cdvFileViewTypeList": icon(
    '<path d="M3 5h.01"/><path d="M3 12h.01"/><path d="M3 19h.01"/><path d="M8 5h13"/><path d="M8 12h13"/><path d="M8 19h13"/>',
  ),
} as const;

const ICON_BUTTONS = Object.keys(BUTTON_ICONS).join(",");
const CHEVRON = icon('<path d="m6 9 6 6 6-6"/>');

/**
 * Restyles the extension's page to match the panels around it. It loads after the extension's own
 * stylesheet, so a rule here needs only equal specificity. Row heights may change: the extension
 * measures the table before it draws the lanes.
 */
export const GIT_GRAPH_STYLES = `
html{font-size:13px}
body{font-family:var(--vscode-font-family);font-size:13px;color:var(--vscode-editor-foreground);background:var(--vscode-editor-background);-webkit-font-smoothing:antialiased}
::-webkit-scrollbar{width:6px;height:6px}
::-webkit-scrollbar-thumb{background:var(--t3-border);border-radius:3px}
::-webkit-scrollbar-thumb:hover{background:var(--t3-muted-foreground)}
a,span.internalUrl{color:var(--vscode-textLink-foreground);text-decoration:none}
a:hover,span.internalUrl:hover{text-decoration:underline}

/* Toolbar */
#controls,#controls.fetchSupported{display:flex;align-items:center;gap:12px;box-sizing:border-box;height:44px;padding:0 152px 0 12px;border-bottom:1px solid var(--t3-border);line-height:28px;text-align:left;font-weight:400}
#controls.fetchSupported{padding-right:180px}
#repoControl,#branchControl,#showRemoteBranchesControl{margin:0;min-width:0}
#repoControl>.unselectable,#branchControl>.unselectable{display:none}
#repoDropdown,#branchDropdown{margin:0;max-width:100%}
#showRemoteBranchesControl{flex:0 1 auto;overflow:hidden;text-overflow:ellipsis;color:var(--t3-muted-foreground);font-size:12px;cursor:pointer}
#showRemoteBranchesControl:hover{color:var(--vscode-editor-foreground)}
${ICON_BUTTONS}{border-radius:6px;color:var(--t3-muted-foreground)}
#findBtn,#terminalBtn,#settingsBtn,#fetchBtn,#refreshBtn{width:28px;height:28px;margin-top:-14px}
#refreshBtn{right:8px}
#settingsBtn,#fetchBtn{right:36px}
#terminalBtn,#controls.fetchSupported #settingsBtn{right:64px}
#findBtn,#controls.fetchSupported #terminalBtn{right:92px}
#controls.fetchSupported #findBtn{right:120px}
:is(${ICON_BUTTONS}):hover{background:var(--t3-accent);color:var(--vscode-editor-foreground)}
:is(${ICON_BUTTONS})>svg{display:none}
:is(${ICON_BUTTONS})::before{content:"";position:absolute;inset:6px;background:currentColor;mask:var(--t3-icon) center/contain no-repeat}
${Object.entries(BUTTON_ICONS)
  .map(([selector, image]) => `${selector}{--t3-icon:${image}}`)
  .join("\n")}
#refreshBtn.refreshing::before{animation:loadingIconAnimation 1.2s linear infinite}

/* Branch and repository pickers */
.dropdownCurrentValue{height:28px;line-height:26px;padding:0 26px 0 9px;border:1px solid var(--t3-input);border-radius:6px;background:var(--vscode-menu-background);font-size:12px;font-weight:500}
.dropdownCurrentValue:hover{background:var(--t3-accent)}
.dropdown.dropdownOpen .dropdownCurrentValue{border-radius:6px}
.dropdownCurrentValue:after,.dropdown.dropdownOpen .dropdownCurrentValue:after,.customSelectCurrent:after,.customSelectContainer.open .customSelectCurrent:after{top:50%;right:8px;width:12px;height:12px;margin-top:-6px;border:0;background:var(--t3-muted-foreground);mask:${CHEVRON} center/contain no-repeat}
.dropdownMenu,.contextMenu,.customSelectOptions{box-sizing:border-box;padding:4px;border:1px solid var(--t3-border);border-radius:8px;background:var(--vscode-menu-background);box-shadow:0 16px 40px -18px var(--t3-shadow)}
.dropdownMenu{min-width:200px;margin-top:4px}
.dropdownFilter{padding:0 0 4px}
.dropdownFilterInput{padding:5px 8px;border:1px solid var(--t3-input);border-radius:6px;font-family:inherit;font-size:12px}
.dropdownFilterInput:focus{border-color:var(--vscode-focusBorder)}
.dropdownOption,.contextMenu li.contextMenuItem,.customSelectOption{padding:4px 8px;border-radius:4px;background:transparent;font-size:13px;line-height:20px;cursor:pointer}
.dropdown.multi .dropdownOption,.contextMenu.checked li.contextMenuItem,.customSelectOptions.multiple>.customSelectOption{padding-left:28px}
.dropdownOption.selected,.customSelectOptions>.customSelectOption.selected{background:var(--t3-accent)}
.dropdownNoResults{padding:4px 8px;color:var(--t3-muted-foreground);font-style:normal}
.dropdownOptionMultiSelected{top:6px;left:8px}
.contextMenu{min-width:200px;font-size:13px}
.contextMenu.checked li.contextMenuItem .contextMenuItemCheck{left:8px}
.contextMenu li.contextMenuDivider{margin:4px;border-top:1px solid var(--t3-border);opacity:1}

/* Commit table */
#commitTable th{padding:0 8px;border-bottom:1px solid var(--t3-border);line-height:20px;font-size:11px;font-weight:500;text-align:left;color:var(--t3-muted-foreground)}
#commitTable td{padding:0 8px;line-height:28px;font-size:13px}
#commitTable th:first-child,#commitTable th:first-child~th:last-child,#commitTable tr.commit td:last-child{padding-right:12px}
#commitTable th:first-child{padding-left:12px}
#commitTable.autoLayout :is(th,td).dateCol,#commitTable.autoLayout :is(th,td).authorCol{max-width:116px}
#commitTable tr:is(.commit) td.text,#commitTable td.dateCol,#commitTable td.authorCol{color:var(--t3-muted-foreground);font-size:12px}
#commitTable tr.commit td.text:last-child:not(.dateCol,.authorCol){font-family:var(--vscode-editor-font-family);font-size:11px}
#commitTable tr.commit.current span.description .text,#uncommittedChanges b{font-weight:600}
#commitTable tr.commit.mute td.text,#commitTable tr.commit.mute span.description .text{opacity:.6}
.resizeCol.left{border-left:1px solid transparent}
#tableColHeaders:hover .resizeCol.left{border-left-color:var(--t3-border)}
#commitTable tr.commit:hover,#commitTable tr.commit.contextMenuActive,#commitTable tr.commit.findCurrentCommit:hover,#commitTable tr.commit.graphVertexActive,#commitTable tr.commit.dialogActive{background-color:color-mix(in srgb,var(--t3-accent) 60%,transparent)}
#commitTable tr.commit.commitDetailsOpen,#commitTable tr.commit.commitDetailsOpen:is(:hover,.contextMenuActive,.dialogActive,.graphVertexActive){background-color:var(--t3-accent)}
.commit .avatar>img{border-radius:50%;margin-top:5px;margin-right:6px}
.commitHeadDot{margin-top:9px;margin-right:7px}
.gitRef,#commitTable tr.commit.commitDetailsOpen:is(:hover,.contextMenuActive,.dialogActive,.graphVertexActive) .gitRef{height:20px;margin-top:4px;margin-right:6px;border:0;border-radius:4px;line-height:20px;font-size:11px;font-weight:500;background-color:color-mix(in srgb,var(--git-graph-color) 16%,transparent)}
.gitRef>svg{width:12px;height:12px;padding:4px 0 4px 6px;background:transparent;fill:var(--git-graph-color)}
.gitRefName,.gitRefHeadRemote{height:20px;padding:0 6px 0 5px;line-height:20px}
.gitRefHeadRemote{border-left:1px solid color-mix(in srgb,var(--git-graph-color) 30%,transparent);color:var(--t3-muted-foreground);font-style:normal}
.gitRef.active{background-color:color-mix(in srgb,var(--git-graph-color) 28%,transparent)}
.gitRef.active .gitRefName{font-weight:600}
#scrollShadow.active{box-shadow:none;height:1px;background:var(--t3-border)}
#footer .roundedBtn,#rescanForReposBtn{width:fit-content;margin:12px auto;padding:0 12px}
#loadingHeader{font-size:13px;font-weight:400;color:var(--t3-muted-foreground)}

/* Commit details */
#cdv.inline td,#cdv.docked{background-color:var(--t3-surface);line-height:20px;font-size:12px}
#cdv.docked{border-top:1px solid var(--t3-border)}
#cdvSummary,#cdvFiles,#cdvLoading{border-right:1px solid var(--t3-border)}
#cdvFiles{border-right:0}
#cdvSummary{padding:12px}
#cdvFiles{padding:8px 8px 12px 4px}
.cdvSummaryKeyValues b{font-weight:500;color:var(--t3-muted-foreground)}
.cdvSummaryAvatar>img{width:40px;border-radius:50%}
#cdv.inline #cdvContent{border-left:0}
#cdv.inline .cdvHeightResize{border-bottom:1px solid var(--t3-border)}
#cdv.docked .cdvHeightResize{border-top:0}
#cdvContent{right:36px}
#cdvControls{width:36px}
.cdvControlBtn,#cdvFileViewTypeTree,#cdvFileViewTypeList{margin:4px;width:28px;height:28px;border-radius:6px;background:transparent}
.cdvControlBtn.active,.cdvControlBtn.active:hover{background:var(--t3-accent);color:var(--vscode-editor-foreground)}
#cdvFiles li{margin-top:0;line-height:24px}
.fileTreeFileIcon,.fileTreeFolderIcon,.fileTreeRepoIcon,.fileTreeFileAction,#cdvLastFileViewed{height:24px}
svg.openFolderIcon,svg.closedFolderIcon,svg.fileIcon,.fileTreeFileAction svg,.fileTreeFileAction.copyGitFile svg,.fileTreeFileAction.viewGitFileAtRevision svg,.fileTreeFileAction.openGitFile svg,#cdvLastFileViewed svg{top:5.5px}
.fileTreeFileRecord:hover{background:var(--t3-accent);border-radius:4px}
.fileTreeFileAddDel{color:var(--t3-muted-foreground);font-variant-numeric:tabular-nums}

/* Lane tooltip */
#graphTooltipContent{border-width:1px;border-radius:8px;font-size:12px}
#graphTooltipShadow{border-radius:8px;box-shadow:0 16px 40px -18px var(--t3-shadow)}
.graphTooltipTitle{font-weight:600}
.graphTooltipSection{border-top:1px solid var(--t3-border)}
.graphTooltipRef{border:0;border-radius:4px;background:var(--t3-accent)}

/* Dialogs */
#eventCaptureElem.dialogBacking,#dialogBacking{background:rgb(0 0 0 / 32%)}
.dialog{border:1px solid var(--t3-border);border-radius:12px;box-shadow:0 16px 40px -18px var(--t3-shadow);text-align:left;line-height:20px}
.dialogContent{padding:20px;max-width:380px}
.dialogContent::after{content:"";display:block;clear:both}
.dialogContent b i{font-style:normal;font-weight:600}
.dialogContent>table.dialogForm{margin-top:4px;max-width:100%}
.dialogContent>table.dialogForm.single .dialogFormCheckbox{text-align:left}
.dialogContent>table.dialogForm td:not(.inputCol){color:var(--t3-muted-foreground)}
.dialogContent>table.dialogForm input[type=text],.customSelectCurrent{padding:5px 8px;border:1px solid var(--t3-input);border-radius:6px;background:transparent}
.customSelectContainer{height:30px}
.customSelectCurrent{padding-right:26px;line-height:18px}
.customSelectContainer.open .customSelectCurrent{border-radius:6px}
.customSelectOptions{margin-top:4px}
.dialogContent>table.dialogForm input[type=text]:focus,.customSelectCurrent:focus,.customSelectContainer.open .customSelectCurrent{border-color:var(--vscode-focusBorder)}
.roundedBtn,.dialog .roundedBtn{border:1px solid var(--t3-input);border-radius:6px;background:var(--vscode-menu-background);font-size:13px;font-weight:500;line-height:26px}
.roundedBtn:hover,.dialog .roundedBtn:hover{background:var(--t3-accent)}
.dialog .roundedBtn{float:right;padding:0 12px;margin:16px 0 0 8px}
.dialog #dialogAction,.dialog #dialogAction:hover{border-color:var(--t3-primary);background:var(--t3-primary);color:var(--t3-primary-foreground);box-shadow:none}
.dialog #dialogAction:hover{opacity:.9}
.dialog.noInput #dialogAction,.dialog.inputInvalid #dialogAction{background:var(--t3-primary);opacity:.5}
.customCheckbox,.customRadio,label:hover>.customCheckbox,label:hover>.customRadio{border-color:var(--t3-input);background:transparent}
.customCheckbox{border-radius:4px}
label>input[type=checkbox]:checked~.customCheckbox,label>input[type=radio]:checked~.customRadio{border-color:var(--t3-primary);background:var(--t3-primary)}
label>input[type=checkbox]:checked~.customCheckbox:after,.settingsSection label>input[type=checkbox]:checked~.customCheckbox:after,.dialogContent .dialogFormCheckbox>label>input[type=checkbox]:checked~.customCheckbox:after{border-color:var(--t3-primary-foreground)}
label>input[type=radio]:checked~.customRadio:after,.dialogContent .dialogFormRadio>label>input[type=radio]:checked~.customRadio:after{background:var(--t3-primary-foreground)}

/* Find and repository settings */
.findWidget,#settingsWidget{right:12px;box-sizing:border-box;max-width:calc(100vw - 24px);border:1px solid var(--t3-border);border-radius:8px;box-shadow:none}
.findWidget{height:36px}
.findWidget.active,#settingsWidget.active{top:8px;box-shadow:0 16px 40px -18px var(--t3-shadow)}
#findInput{border-radius:4px;font-family:inherit}
.findModifier,#findPrev,#findNext,#findOpenCdv,#findClose{border-radius:4px}
#findPrev:not(.disabled):hover,#findNext:not(.disabled):hover,#findOpenCdv:hover,#findClose:hover,#settingsClose:hover{background:var(--t3-accent)}
#settingsWidget{padding:4px 8px 8px}
#settingsWidget h2{font-size:14px;font-weight:600;text-align:left}
#settingsClose{border-radius:6px}
.settingsSection h3{font-size:13px;font-weight:600;text-align:left}
.settingsSection>table th{font-size:12px;font-weight:500;color:var(--t3-muted-foreground)}
.settingsSection:before,.settingsSection>table tr.lineAbove td:before,.settingsSection>table tr.lineBelow td:after,.settingsSection .settingsSectionButtons.lineAbove:before{background-color:var(--t3-border);opacity:1}

/* A side panel is narrower than an editor: stack the details, and leave the hash to them. */
@media (max-width:640px){
  #commitTable th[data-col="4"],#commitTable th[data-col="4"]~th,#commitTable tr.commit td.text:nth-child(5){display:none}
  .resizeCol{display:none}
  .gitRefName,.gitRefHeadRemote{max-width:132px;overflow:hidden;text-overflow:ellipsis;vertical-align:top}
  #cdvContent{overflow-y:auto}
  #cdvSummary,#cdvFiles{position:static;width:auto!important;border-right:0;overflow:visible}
  #cdvFiles{margin:0 12px;padding:8px 0 12px;border-top:1px solid var(--t3-border)}
  #cdvFiles>ul{padding-left:0}
  #cdvDivider{display:none}
}
@media (max-width:460px){
  #commitTable .authorCol{display:none}
  #showRemoteBranchesControl{display:none}
}
`;

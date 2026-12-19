// Risks the synthetic command fixtures do not measure. Reviewed by hand
// whenever a command rule changes. When a risk gets a fixture, move it into
// packages/core/fixtures/commands.fixtures.ts and delete it here.

export const UNCOVERED_RISKS = {
  falsePositives: {
    "command.download-and-run": [
      "Official installers that use this shape (Homebrew, rustup, nvm, Oh My Zsh and many vendor scripts). The finding is accurate, but someone who meant to run the installer will see it as noise.",
      "Dockerfiles and CI configuration copied to review or edit, not to run.",
      "Advice that quotes the full command as an example of what not to do.",
      "wget piped into a shell without -O-, where wget writes to a file and the shell receives nothing.",
    ],
    "command.powershell-download-run": [
      "Official installers that use this shape (Scoop, Chocolatey, some vendor scripts). The finding is accurate but expected by someone who meant to run them.",
      "Text that quotes `iwr … | iex` as an example, written as a real command.",
    ],
    "command.hidden-window": [
      "Scheduled-task and login scripts copied to edit them, where a hidden window is the point.",
      "Other programs with an option spelt -w hidden or -WindowStyle Hidden. The flag is matched without PowerShell in front of it.",
    ],
    "command.encoded-powershell": [
      "Management and deployment tools that pass scripts with -EncodedCommand to avoid quoting problems, copied from their logs.",
    ],
    "command.run-box-disguise": [
      "A line in a script that starts with one of the listed programs and has a comment aligned 40 or more blanks to the right.",
      "A comment that mentions verification for a real reason, such as `curl … # verification code endpoint`.",
    ],
    "command.defender-disabled": [
      "Administrators turning Defender features off on purpose, on build machines or test virtual machines.",
    ],
    "command.firewall-disabled": [
      "Troubleshooting guides and lab set-up notes that turn the firewall off. Reported at medium severity for this reason.",
    ],
    "command.execution-policy-bypass": [
      "Installers, build scripts and editor tasks that bypass the policy for one session. Reported at medium, raised to high only next to a download-and-run or an encoded command.",
      "Another tool's option starting -ex followed by the word bypass.",
    ],
    "command.recursive-delete-system": [
      "Container build steps that clear a folder such as /opt or /var inside a throwaway image.",
      "Prose that wraps the command in $( ) or other shell syntax.",
    ],
    "command.disk-wipe": [
      "Formatting a new data disk or partition, for example with mkfs on /dev/sdb1, during set-up.",
      "Provisioning scripts for virtual machines whose disks are meant to be wiped.",
    ],
  },
  falseNegatives: {
    "command.download-and-run": [
      "Download and run as two steps, on one line or several: `curl -o x.sh … && bash x.sh`.",
      "Interpreters other than POSIX shells (python, perl, ruby, node reading standard input). Left out because `| python3 -m json.tool` is common and harmless.",
      "`eval \"$(curl …)\"`, `. <(curl …)` with the dot command, and download tools other than curl and wget.",
      "Program names hidden in variables or built from strings, such as `$(echo curl)`.",
      "A pipe more than 500 characters after the download word.",
    ],
    "command.powershell-download-run": [
      "Download and run on separate lines or through a variable: `$s = irm …; iex $s`.",
      "Other ways to run downloaded content: Invoke-Command, .Invoke(), Start-Process on a downloaded file, and programs that fetch a URL themselves (`mshta https://…`, `msiexec /i https://…`, `certutil -urlcache`).",
      "Obfuscated names: `'i'+'ex'`, aliases made with Set-Alias, `&(gcm i*x)`, backticks inside words.",
    ],
    "command.hidden-window": [
      "conhost --headless, Start-Process -NoNewWindow, cmd's start /min, and VBScript or shortcut files that hide the window.",
      "The numeric form (-w 1) when no powershell or pwsh word comes before it on the line.",
    ],
    "command.encoded-powershell": [
      "Payloads under 40 base64 characters.",
      "Payloads split with cmd's ^ escapes or built from variables, and scripts that decode base64 themselves with [Convert]::FromBase64String.",
      "Dash characters other than -, /, en dash and em dash.",
    ],
    "command.run-box-disguise": [
      "Lures that are not comments: text in a quoted argument, an echo, or a second statement.",
      "Program paths in quotes that contain spaces, such as \"C:\\Program Files\\PowerShell\\7\\pwsh.exe\".",
      "Lure wording other than the fixed English phrases, including other languages.",
      "Padding of fewer than 40 blanks with a comment that uses none of the phrases.",
    ],
    "command.defender-disabled": [
      "Exclusions such as Add-MpPreference -ExclusionPath C:\\, which leave Defender on but blind.",
      "Policy keys set with Set-ItemProperty or New-ItemProperty, Stop-Service, and other security products.",
    ],
    "command.firewall-disabled": [
      "iptables -F or -P INPUT ACCEPT, nft flush ruleset, pfctl -d, macOS socketfilterfw, and rules that allow all inbound traffic.",
    ],
    "command.execution-policy-bypass": [
      "$env:PSExecutionPolicyPreference, registry changes, and running a script as text (`Get-Content x.ps1 | iex`), which needs no policy change.",
    ],
    "command.recursive-delete-system": [
      "Targets in variables, such as `rm -rf \"$DIR/\"` with DIR empty, the classic accident.",
      "find / -delete, xargs rm, Get-ChildItem … | Remove-Item, chmod -R 000 /, and folders below the listed ones that still break the system.",
    ],
    "command.disk-wipe": [
      "diskpart scripts (select disk, clean), cipher /w, shred, blkdiscard, sgdisk --zap-all, parted mklabel.",
      "dd with of= in quotes or a variable, and cmd format without a switch in the middle of a clip.",
    ],
    "all rules": [
      "Commands assembled at run time from variables, string joins or decoded text.",
      "Shells other than POSIX shells, PowerShell and cmd, such as fish and nushell, and AppleScript.",
      "A line that starts with # and holds no ;, &, |, <, >, backtick or $( is treated as a comment and not checked.",
      "The rules do not know where the text is going: a command pasted into a chat or a document is flagged the same as one pasted into a terminal.",
      "Anything past the 256 KiB full-scan limit (reported as a partial scan, not as clean).",
    ],
  },
} as const;

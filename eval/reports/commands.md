# Commands pack evaluation (pack 0.1.0)

> These figures come from synthetic fixtures written by the same people who wrote the rules.
> They check the rules against their targets. They are **not** a measure of real-world accuracy
> and must not be quoted as one (decision D12).

Fixtures: 75 (58 positive, 14 near-miss negative, 3 known false positive).

## Overall

| Measure | Value |
| --- | --- |
| True positives | 64 |
| False positives, known and accepted | 3 |
| False positives, unexpected | 0 |
| Missed | 0 |
| Precision, counting known false positives | 95.5% |
| Precision, unexpected false positives only | 100.0% |
| Recall | 100.0% |
| Scan time per fixture, median / 99th percentile | 0 ms / 7 ms |

## Per rule

| Rule | TP | FP (known) | FP (unexpected) | Missed | Precision | Recall | Recall target | Result |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `command.run-box-disguise` | 5 | 0 | 0 | 0 | 100.0% | 100.0% | 95% | meets target |
| `command.download-and-run` | 9 | 0 | 0 | 0 | 100.0% | 100.0% | 95% | meets target |
| `command.powershell-download-run` | 8 | 0 | 0 | 0 | 100.0% | 100.0% | 95% | meets target |
| `command.encoded-powershell` | 4 | 0 | 0 | 0 | 100.0% | 100.0% | 95% | meets target |
| `command.hidden-window` | 7 | 1 | 0 | 0 | 87.5% | 100.0% | 90% | meets target |
| `command.defender-disabled` | 5 | 0 | 0 | 0 | 100.0% | 100.0% | 95% | meets target |
| `command.firewall-disabled` | 5 | 0 | 0 | 0 | 100.0% | 100.0% | 90% | meets target |
| `command.execution-policy-bypass` | 5 | 0 | 0 | 0 | 100.0% | 100.0% | 90% | meets target |
| `command.recursive-delete-system` | 9 | 1 | 0 | 0 | 90.0% | 100.0% | 95% | meets target |
| `command.disk-wipe` | 7 | 1 | 0 | 0 | 87.5% | 100.0% | 95% | meets target |

## False positives found in the fixtures

- **kfp-markdown-warning** flagged by `command.recursive-delete-system` (known, accepted): Markdown warning that quotes the command in backticks.
  Backticks run a command in a shell, so text inside them is checked as a command. A warning about the command and the command itself look the same; ClipTripwire cannot tell which the reader will do with it.
- **kfp-usb-installer** flagged by `command.disk-wipe` (known, accepted): Writing an installer image to a USB stick.
  This is a normal task, and it does erase the stick. The rule cannot tell a USB stick from the system disk, because device names say nothing about what is plugged in.
- **kfp-docs-flag** flagged by `command.hidden-window` (known, accepted): Documentation describing the hidden-window flag.
  The flag is matched on its own, without a PowerShell command in front, so prose that names it is flagged. Requiring the command would miss Start-Process and other ways to pass the flag.

## Missed

None.

## False-positive risks the fixtures do not cover

Cases likely to be flagged wrongly in real use, which no fixture measures yet:

- `command.download-and-run`: Official installers that use this shape (Homebrew, rustup, nvm, Oh My Zsh and many vendor scripts). The finding is accurate, but someone who meant to run the installer will see it as noise.
- `command.download-and-run`: Dockerfiles and CI configuration copied to review or edit, not to run.
- `command.download-and-run`: Advice that quotes the full command as an example of what not to do.
- `command.download-and-run`: wget piped into a shell without -O-, where wget writes to a file and the shell receives nothing.
- `command.powershell-download-run`: Official installers that use this shape (Scoop, Chocolatey, some vendor scripts). The finding is accurate but expected by someone who meant to run them.
- `command.powershell-download-run`: Text that quotes `iwr … | iex` as an example, written as a real command.
- `command.hidden-window`: Scheduled-task and login scripts copied to edit them, where a hidden window is the point.
- `command.hidden-window`: Other programs with an option spelt -w hidden or -WindowStyle Hidden. The flag is matched without PowerShell in front of it.
- `command.encoded-powershell`: Management and deployment tools that pass scripts with -EncodedCommand to avoid quoting problems, copied from their logs.
- `command.run-box-disguise`: A line in a script that starts with one of the listed programs and has a comment aligned 40 or more blanks to the right.
- `command.run-box-disguise`: A comment that mentions verification for a real reason, such as `curl … # verification code endpoint`.
- `command.defender-disabled`: Administrators turning Defender features off on purpose, on build machines or test virtual machines.
- `command.firewall-disabled`: Troubleshooting guides and lab set-up notes that turn the firewall off. Reported at medium severity for this reason.
- `command.execution-policy-bypass`: Installers, build scripts and editor tasks that bypass the policy for one session. Reported at medium, raised to high only next to a download-and-run or an encoded command.
- `command.execution-policy-bypass`: Another tool's option starting -ex followed by the word bypass.
- `command.recursive-delete-system`: Container build steps that clear a folder such as /opt or /var inside a throwaway image.
- `command.recursive-delete-system`: Prose that wraps the command in $( ) or other shell syntax.
- `command.disk-wipe`: Formatting a new data disk or partition, for example with mkfs on /dev/sdb1, during set-up.
- `command.disk-wipe`: Provisioning scripts for virtual machines whose disks are meant to be wiped.

## Known gaps (likely misses)

- `command.download-and-run`: Download and run as two steps, on one line or several: `curl -o x.sh … && bash x.sh`.
- `command.download-and-run`: Interpreters other than POSIX shells (python, perl, ruby, node reading standard input). Left out because `| python3 -m json.tool` is common and harmless.
- `command.download-and-run`: `eval "$(curl …)"`, `. <(curl …)` with the dot command, and download tools other than curl and wget.
- `command.download-and-run`: Program names hidden in variables or built from strings, such as `$(echo curl)`.
- `command.download-and-run`: A pipe more than 500 characters after the download word.
- `command.powershell-download-run`: Download and run on separate lines or through a variable: `$s = irm …; iex $s`.
- `command.powershell-download-run`: Other ways to run downloaded content: Invoke-Command, .Invoke(), Start-Process on a downloaded file, and programs that fetch a URL themselves (`mshta https://…`, `msiexec /i https://…`, `certutil -urlcache`).
- `command.powershell-download-run`: Obfuscated names: `'i'+'ex'`, aliases made with Set-Alias, `&(gcm i*x)`, backticks inside words.
- `command.hidden-window`: conhost --headless, Start-Process -NoNewWindow, cmd's start /min, and VBScript or shortcut files that hide the window.
- `command.hidden-window`: The numeric form (-w 1) when no powershell or pwsh word comes before it on the line.
- `command.encoded-powershell`: Payloads under 40 base64 characters.
- `command.encoded-powershell`: Payloads split with cmd's ^ escapes or built from variables, and scripts that decode base64 themselves with [Convert]::FromBase64String.
- `command.encoded-powershell`: Dash characters other than -, /, en dash and em dash.
- `command.run-box-disguise`: Lures that are not comments: text in a quoted argument, an echo, or a second statement.
- `command.run-box-disguise`: Program paths in quotes that contain spaces, such as "C:\Program Files\PowerShell\7\pwsh.exe".
- `command.run-box-disguise`: Lure wording other than the fixed English phrases, including other languages.
- `command.run-box-disguise`: Padding of fewer than 40 blanks with a comment that uses none of the phrases.
- `command.defender-disabled`: Exclusions such as Add-MpPreference -ExclusionPath C:\, which leave Defender on but blind.
- `command.defender-disabled`: Policy keys set with Set-ItemProperty or New-ItemProperty, Stop-Service, and other security products.
- `command.firewall-disabled`: iptables -F or -P INPUT ACCEPT, nft flush ruleset, pfctl -d, macOS socketfilterfw, and rules that allow all inbound traffic.
- `command.execution-policy-bypass`: $env:PSExecutionPolicyPreference, registry changes, and running a script as text (`Get-Content x.ps1 | iex`), which needs no policy change.
- `command.recursive-delete-system`: Targets in variables, such as `rm -rf "$DIR/"` with DIR empty, the classic accident.
- `command.recursive-delete-system`: find / -delete, xargs rm, Get-ChildItem … | Remove-Item, chmod -R 000 /, and folders below the listed ones that still break the system.
- `command.disk-wipe`: diskpart scripts (select disk, clean), cipher /w, shred, blkdiscard, sgdisk --zap-all, parted mklabel.
- `command.disk-wipe`: dd with of= in quotes or a variable, and cmd format without a switch in the middle of a clip.
- `all rules`: Commands assembled at run time from variables, string joins or decoded text.
- `all rules`: Shells other than POSIX shells, PowerShell and cmd, such as fish and nushell, and AppleScript.
- `all rules`: A line that starts with # and holds no ;, &, |, <, >, backtick or $( is treated as a comment and not checked.
- `all rules`: The rules do not know where the text is going: a command pasted into a chat or a document is flagged the same as one pasted into a terminal.
- `all rules`: Anything past the 256 KiB full-scan limit (reported as a partial scan, not as clean).

**Result: pass.**

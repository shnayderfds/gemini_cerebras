$path = "popup.js"
$lines = Get-Content $path
$lines = $lines | Where-Object { $_ -notmatch "if \(command\.action === 'scroll'\) \{\\n" }
$lines = $lines | Where-Object { $_ -notmatch "agentSession\.scrollMemory =" -or $_ -notmatch "\\n" }
Set-Content $path $lines

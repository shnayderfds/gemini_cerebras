$path = "popup.js"
$lines = Get-Content $path
$insertAfter = ($lines | Select-String -Pattern "User \(on coursera.org\):" | Select-Object -First 1).LineNumber
$insertLines = @(
    "",
    'User (on any page): "how ai works"',
    ' {"correctedQuery": "How AI works", "searchQuery": "how AI works", "intent": "general", "destination": "", "destinationUrl": "", "needsClarification": true, "clarificationQuestion": "Do you want a web article (Google), a video (YouTube), or a specific site?"}'
)
$index = $insertAfter + 1
$lines = $lines[0..($index-1)] + $insertLines + $lines[$index..($lines.Length-1)]
Set-Content $path $lines

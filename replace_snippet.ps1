$path = "popup.js"
$content = Get-Content -Raw $path
$old = '{"correctedQuery": "Search how to cook pizza", "searchQuery": "how to cook pizza", "intent": "search_article", "destination": "google", "destinationUrl": "https://www.google.com", "needsClarification": false, "clarificationQuestion": ""}'
$new = '{"correctedQuery": "Search how to cook pizza", "searchQuery": "how to cook pizza", "intent": "search_article", "destination": "", "destinationUrl": "", "needsClarification": true, "clarificationQuestion": "Do you want me to search Google, YouTube, or a specific site?"}'
if ($content -notmatch [regex]::Escape($old)) { Write-Error "Target string not found"; exit 1 }
$content = $content.Replace($old, $new)
Set-Content $path $content

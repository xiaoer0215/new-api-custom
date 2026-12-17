export function codexProfileName(origin: string) {
  return 'site-' + new URL(origin).host.replace(/[^a-z0-9-]/gi, '-')
}

export function codexProfileCommand(
  platform: string,
  origin: string,
  model: string
) {
  const profile = codexProfileName(origin)
  const config = [
    'model_provider = "site_gateway"',
    'model = ' + JSON.stringify(model),
    '',
    '[model_providers.site_gateway]',
    'name = "Gateway"',
    'base_url = ' + JSON.stringify(origin + '/v1'),
    'wire_api = "responses"',
  ].join('\n')

  if (platform === 'write-powershell') {
    return [
      '& {',
      "  $ErrorActionPreference = 'Stop'",
      "  $dir = if ($env:CODEX_HOME) { $env:CODEX_HOME } else { Join-Path $HOME '.codex' }",
      `  $path = Join-Path $dir '${profile}.config.toml'`,
      "  $secret = Read-Host 'API key' -AsSecureString",
      "  $token = [Net.NetworkCredential]::new('', $secret).Password",
      "  if ($token -cnotmatch '\\A[A-Za-z0-9._~+/=-]+\\z') { throw 'Invalid API key' }",
      "  $config = @'",
      config,
      "'@",
      "  $config += [Environment]::NewLine + 'http_headers = { Authorization = \"Bearer ' + $token + '\" }'",
      '  [IO.Directory]::CreateDirectory($dir) | Out-Null',
      '  $temp = Join-Path $dir ([IO.Path]::GetRandomFileName())',
      '  try {',
      '    [IO.File]::WriteAllText($temp, $config, [Text.UTF8Encoding]::new($false))',
      '    Move-Item -LiteralPath $temp -Destination $path -Force',
      '  } finally { if ([IO.File]::Exists($temp)) { [IO.File]::Delete($temp) } }',
      '}',
    ].join('\n')
  }
  return [
    '(',
    '  set -e',
    '  umask 077',
    '  dir="${CODEX_HOME:-$HOME/.codex}"',
    '  IFS= read -rs -p "API key: " token',
    "  printf '\\n'",
    `  [[ "$token" =~ ^[a-zA-Z0-9._~+/=-]+$ ]] || { echo 'Invalid API key' >&2; exit 1; }`,
    '  mkdir -p "$dir"',
    '  temp=$(mktemp "$dir/.site-profile.XXXXXX")',
    `  trap 'rm -f "$temp"' EXIT`,
    `  cat > "$temp" <<'CODEX_CONFIG'`,
    config,
    'CODEX_CONFIG',
    `  printf 'http_headers = { Authorization = "Bearer %s" }\\n' "$token" >> "$temp"`,
    `  mv -f "$temp" "$dir/${profile}.config.toml"`,
    ')',
  ].join('\n')
}

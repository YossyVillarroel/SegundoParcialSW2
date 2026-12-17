param([ValidateSet('ADMINISTRADOR', 'OPERADOR')][string] $ApplicationRole = 'ADMINISTRADOR')
# Ejecutar desde cualquier directorio; la contrasena se transmite solo por stdin privado.
$ErrorActionPreference = 'Stop'
function Invoke-LocalAdminWorker([hashtable] $Request) {
    $start = New-Object System.Diagnostics.ProcessStartInfo
    $start.FileName = (Get-Command node.exe -ErrorAction Stop).Source
    $worker = if ($ApplicationRole -eq 'OPERADOR') { 'create-local-operator.cjs' } else { 'create-local-admin.cjs' }
    $start.Arguments = '"' + (Join-Path $PSScriptRoot $worker) + '"'
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $start.RedirectStandardInput = $true
    $start.RedirectStandardOutput = $true
    $start.RedirectStandardError = $true
    $process = New-Object System.Diagnostics.Process
    $process.StartInfo = $start
    $bytes = $null
    try {
        $null = $process.Start()
        $bytes = [System.Text.Encoding]::UTF8.GetBytes(($Request | ConvertTo-Json -Compress))
        $process.StandardInput.BaseStream.Write($bytes, 0, $bytes.Length)
        $process.StandardInput.BaseStream.Close()
        $output = $process.StandardOutput.ReadToEnd()
        $null = $process.StandardError.ReadToEnd()
        $process.WaitForExit()
        if ($process.ExitCode -ne 0) { throw 'No se pudo completar la operacion en Keycloak.' }
        $result = $output | ConvertFrom-Json
        if ($result.error) { throw 'No se pudo completar la operacion en Keycloak.' }
        return $result
    } finally {
        if ($bytes) { [Array]::Clear($bytes, 0, $bytes.Length) }
        $process.Dispose()
    }
}
$securePassword = $null
$pointer = [IntPtr]::Zero
$request = $null
try {
    $username = Read-Host 'Usuario local que quieres crear'
    $result = Invoke-LocalAdminWorker @{ action = 'check'; username = $username }
    if ($result.exists) { Write-Host $result.message; return }
    $securePassword = Read-Host 'Contrasena' -AsSecureString
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
    $request = @{ action = 'create'; username = $username; password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
    $result = Invoke-LocalAdminWorker $request
    Write-Host $result.message
} catch {
    Write-Host 'Operacion no completada. No se muestran credenciales. Comprueba Keycloak y su configuracion local.'
    exit 1
} finally {
    if ($request) { $request.password = $null; $request.Clear() }
    if ($pointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
    if ($securePassword) { $securePassword.Dispose() }
}

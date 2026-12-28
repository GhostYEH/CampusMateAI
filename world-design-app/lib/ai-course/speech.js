import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { join } from 'node:path';

// Windows ships a local speech engine. Reuse a single worker for prefetching a
// sentence while the preceding one is playing. Only JSON data goes over stdin.
// The command is constant, never interpolated with lesson text or request fields.
const synthScript = String.raw`
$ErrorActionPreference='Stop'
[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$synthType=[Windows.Media.SpeechSynthesis.SpeechSynthesizer,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime]
$streamType=[Windows.Media.SpeechSynthesis.SpeechSynthesisStream,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime]
$async=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -like 'IAsyncOperation?1'
} | Select-Object -First 1
$waitSpeech=$async.MakeGenericMethod($streamType)
$synth=$synthType::new()
$voices=@($synthType::AllVoices | Where-Object { $_.Language -eq 'zh-CN' })
while ($null -ne ($line=[Console]::ReadLine())) {
  $audio=$null
  $source=$null
  $copy=$null
  try {
    $request=$line | ConvertFrom-Json
    $voice=$voices | Where-Object { $_.DisplayName -eq ('Microsoft '+$request.voice) } | Select-Object -First 1
    if(!$voice) { $voice=$voices[0] }
    if(!$voice) { throw 'No Mandarin voice' }
    $synth.Voice=$voice
    $op=$synth.SynthesizeTextToStreamAsync([string]$request.text)
    $audio=$waitSpeech.Invoke($null,@($op)).GetAwaiter().GetResult()
    $source=[System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($audio)
    $copy=[IO.MemoryStream]::new()
    $source.CopyTo($copy)
    [Console]::WriteLine([Convert]::ToBase64String($copy.ToArray()))
  } catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    [Console]::WriteLine('!')
  } finally {
    if($copy) { $copy.Dispose() }
    if($source) { $source.Dispose() }
    if($audio) { $audio.Dispose() }
  }
}
$synth.Dispose()
`;

const pending = new Map(), cache = new Map();
const queue = [];
let worker, timer, current;
const failure = () => new Error('本机语音不可用');

function processNext() {
  if (current || !worker) return;
  clearTimeout(timer);
  current = queue.shift();
  if (!current) {
    timer = setTimeout(() => {
      const child = worker;
      worker = null;
      child?.stdin.end();
    }, 60000);
    timer.unref();
    return;
  }
  timer = setTimeout(() => worker?.kill(), 12000);
  worker.stdin.write(current.key + '\n');
}

function startWorker() {
  const bin = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const child = spawn(bin, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', synthScript], {
    stdio:['pipe','pipe','pipe'], windowsHide:true,
  });
  worker = child;
  function failed() {
    if (worker !== child) return;
    clearTimeout(timer);
    worker = null;
    current?.reject(failure());
    current = null;
    for (const other of queue.splice(0)) other.reject(failure());
    child.kill();
  }
  child.on('error', failed);
  child.on('close', failed);
  child.stdin.on('error', failed);
  child.stderr.resume();
  createInterface({input:child.stdout}).on('line', line => {
    if (worker !== child || !current) return;
    const file = Buffer.from(line,'base64');
    if (file.length > 44 && file.toString('ascii',0,4) === 'RIFF' && file.toString('ascii',8,12) === 'WAVE') {
      // Keep a bounded in-memory cache. No student text or recordings on disk.
      if (cache.size >= 32) cache.delete(cache.keys().next().value);
      cache.set(current.key,file);
      current.resolve(file);
    } else current.reject(failure());
    current = null;
    processNext();
  });
}

export async function speechClip(text, voice = 'Yaoyao') {
  if (typeof text !== 'string' || !text.trim() || text.length > 240 || !['Huihui','Kangkang','Yaoyao'].includes(voice)) {
    throw new RangeError('语音片段或音色无效');
  }
  if (process.platform !== 'win32') throw failure();
  const key = JSON.stringify({voice,text:text.trim()});
  if (cache.has(key)) return cache.get(key);
  if (pending.has(key)) return pending.get(key);
  if (pending.size >= 12) throw failure();
  if (!worker) startWorker();
  const result = new Promise((resolve,reject) => queue.push({key,resolve,reject}));
  pending.set(key,result);
  processNext();
  try { return await result; }
  finally { pending.delete(key); }
}

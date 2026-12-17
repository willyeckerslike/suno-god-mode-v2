const KIE_BASE = 'https://api.kie.ai';

export const config = {
  runtime: 'edge',
  maxDuration: 30,
};

function getApiKey() {
  const k = process.env.KIE_API_KEY;
  return typeof k === 'string' ? k.trim() : '';
}

function useCurrentApi() {
  return String(process.env.KIE_API_MODE || '').trim().toLowerCase() === 'current';
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function callbackUrl(req) {
  const fixed = process.env.KIE_CALLBACK_URL;
  if (typeof fixed === 'string' && fixed.trim()) return fixed.trim();
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  const proto = req.headers.get('x-forwarded-proto') || 'https';
  if (!host) return 'https://invalid.local/api/kie-callback';
  return `${proto}://${host}/api/kie-callback`;
}

function injectCallback(payload, req) {
  const out = { ...payload };
  if (!out.callBackUrl) out.callBackUrl = callbackUrl(req);
  return out;
}

function currentTaskModel(op) {
  return {
    generate: 'ai-music-api/generate',
    extend: 'ai-music-api/extend',
    uploadCover: 'ai-music-api/upload-and-cover-audio',
    uploadExtend: 'ai-music-api/upload-and-extend-audio',
    addInstrumental: 'ai-music-api/add-instrumental',
    addVocals: 'ai-music-api/add-vocals',
    lyrics: 'ai-music-api/generate-lyrics',
  }[op] || '';
}

function currentInput(op, payload) {
  const p = payload || {};
  const input = {};
  const copy = (from, to = from) => {
    if (p[from] !== undefined && p[from] !== null && p[from] !== '') input[to] = p[from];
  };

  if (op === 'generate') {
    copy('customMode', 'custom_mode');
    copy('instrumental');
    copy('model');
    copy('title');
    copy('prompt');
    copy('lyrics');
    copy('style');
    copy('negativeTags', 'negative_tags');
    copy('vocalGender', 'vocal_gender');
    copy('styleWeight', 'style_weight');
    copy('weirdnessConstraint', 'weirdness_constraint');
    copy('audioWeight', 'audio_weight');
    copy('variety');
    copy('duration');
    copy('maxMode', 'max_mode');
    copy('personaId', 'persona_id');
    return input;
  }

  if (op === 'extend') {
    copy('audioId', 'audio_id');
    copy('prompt');
    copy('style');
    copy('title');
    copy('continueAt', 'continue_at');
    copy('model');
    copy('negativeTags', 'negative_tags');
    copy('vocalGender', 'vocal_gender');
    copy('styleWeight', 'style_weight');
    copy('weirdnessConstraint', 'weirdness_constraint');
    copy('audioWeight', 'audio_weight');
    copy('personaId', 'persona_id');
    return input;
  }

  if (op === 'uploadCover' || op === 'uploadExtend') {
    copy('uploadUrl', 'upload_url');
    copy('customMode', 'custom_mode');
    copy('defaultParamFlag', 'default_param_flag');
    copy('instrumental');
    copy('prompt');
    copy('style');
    copy('title');
    copy('continueAt', 'continue_at');
    copy('model');
    copy('negativeTags', 'negative_tags');
    copy('vocalGender', 'vocal_gender');
    copy('styleWeight', 'style_weight');
    copy('weirdnessConstraint', 'weirdness_constraint');
    copy('audioWeight', 'audio_weight');
    copy('personaId', 'persona_id');
    return input;
  }

  if (op === 'addInstrumental') {
    copy('uploadUrl', 'upload_url');
    copy('title');
    copy('tags');
    copy('negativeTags', 'negative_tags');
    copy('model');
    copy('styleWeight', 'style_weight');
    copy('weirdnessConstraint', 'weirdness_constraint');
    copy('audioWeight', 'audio_weight');
    return input;
  }

  if (op === 'addVocals') {
    copy('uploadUrl', 'upload_url');
    copy('prompt');
    copy('lyrics');
    copy('title');
    copy('style');
    copy('negativeTags', 'negative_tags');
    copy('model');
    copy('vocalGender', 'vocal_gender');
    copy('styleWeight', 'style_weight');
    copy('weirdnessConstraint', 'weirdness_constraint');
    copy('audioWeight', 'audio_weight');
    return input;
  }

  if (op === 'lyrics') {
    copy('prompt');
    copy('lyrics');
    return input;
  }

  return { ...p };
}

function normalizeCurrentTaskResponse(data) {
  const out = data && typeof data === 'object' ? { ...data } : {};
  const task = out.data && typeof out.data === 'object' ? { ...out.data } : null;
  if (!task) return out;
  const response = task.response && typeof task.response === 'object' ? { ...task.response } : null;
  const tracks = response && Array.isArray(response.data) ? response.data : null;
  if (response && tracks) {
    response.sunoData = tracks.map((track) => ({
      ...track,
      id: track.id || track.audio_id,
      audioUrl: track.audioUrl || track.audio_url,
      streamAudioUrl: track.streamAudioUrl || track.stream_audio_url,
      imageUrl: track.imageUrl || track.image_url,
    }));
    task.response = response;
  }
  if (task.status === 'complete') task.status = 'SUCCESS';
  if (task.status === 'failed' || task.status === 'error') task.status = 'GENERATE_AUDIO_FAILED';
  out.data = task;
  return out;
}

async function currentRequest(op, payload, taskId, req, key, signal) {
  if (op === 'recordInfo') {
    const url = `${KIE_BASE}/api/v1/jobs/recordInfo?taskId=${encodeURIComponent(taskId)}`;
    const res = await fetch(url, { method: 'GET', headers: { Authorization: `Bearer ${key}` }, signal });
    const data = await res.json().catch(() => ({ msg: 'Non-JSON from Kie' }));
    return { res, data: normalizeCurrentTaskResponse(data) };
  }

  const model = currentTaskModel(op);
  if (!model) return null;
  const url = `${KIE_BASE}/api/v1/jobs/createTask`;
  const body = {
    model,
    input: currentInput(op, payload),
    callBackUrl: callbackUrl(req),
  };
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  const data = await res.json().catch(() => ({ msg: 'Non-JSON from Kie' }));
  return { res, data };
}

export default async function handler(req) {
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405 });

  const key = getApiKey();
  if (!key) return json({ code: 500, msg: 'KIE_API_KEY is not set.' }, 500);

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ code: 400, msg: 'Invalid JSON body' }, 400);
  }

  const op = body && typeof body.op === 'string' ? body.op : '';
  const payload = body && body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload) ? body.payload : {};
  const taskId = typeof body.taskId === 'string' ? body.taskId : typeof payload.taskId === 'string' ? payload.taskId : '';

  const ac = new AbortController();
  const kill = setTimeout(() => ac.abort(), 25000);

  try {
    if (useCurrentApi() && (currentTaskModel(op) || op === 'recordInfo')) {
      const current = await currentRequest(op, payload, taskId, req, key, ac.signal);
      if (current) {
        return new Response(JSON.stringify(current.data), {
          status: current.res.status,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }

    let url;
    let init = { signal: ac.signal };
    const post = (path, body) => {
      url = `${KIE_BASE}${path}`;
      init = {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: ac.signal,
      };
    };
    const get = (path) => {
      url = `${KIE_BASE}${path}`;
      init = { method: 'GET', headers: { Authorization: `Bearer ${key}` }, signal: ac.signal };
    };

    switch (op) {
      case 'generate': post('/api/v1/generate', injectCallback({ ...payload }, req)); break;
      case 'recordInfo': if (!taskId) return json({ code: 400, msg: 'taskId required' }, 400); get(`/api/v1/generate/record-info?taskId=${encodeURIComponent(taskId)}`); break;
      case 'extend': post('/api/v1/generate/extend', injectCallback({ ...payload }, req)); break;
      case 'lyrics': post('/api/v1/lyrics', injectCallback({ ...payload }, req)); break;
      case 'lyricsInfo': if (!taskId) return json({ code: 400, msg: 'taskId required' }, 400); get(`/api/v1/lyrics/record-info?taskId=${encodeURIComponent(taskId)}`); break;
      case 'mp4': post('/api/v1/mp4/generate', injectCallback({ ...payload }, req)); break;
      case 'mp4Info': if (!taskId) return json({ code: 400, msg: 'taskId required' }, 400); get(`/api/v1/mp4/record-info?taskId=${encodeURIComponent(taskId)}`); break;
      case 'wav': post('/api/v1/wav/generate', injectCallback({ ...payload }, req)); break;
      case 'wavInfo': if (!taskId) return json({ code: 400, msg: 'taskId required' }, 400); get(`/api/v1/wav/record-info?taskId=${encodeURIComponent(taskId)}`); break;
      case 'vocalRemoval': post('/api/v1/vocal-removal/generate', injectCallback({ ...payload }, req)); break;
      case 'vocalInfo': if (!taskId) return json({ code: 400, msg: 'taskId required' }, 400); get(`/api/v1/vocal-removal/record-info?taskId=${encodeURIComponent(taskId)}`); break;
      case 'uploadCover': post('/api/v1/generate/upload-cover', injectCallback({ ...payload }, req)); break;
      case 'uploadExtend': post('/api/v1/generate/upload-extend', injectCallback({ ...payload }, req)); break;
      case 'addInstrumental': post('/api/v1/generate/add-instrumental', injectCallback({ ...payload }, req)); break;
      case 'addVocals': post('/api/v1/generate/add-vocals', injectCallback({ ...payload }, req)); break;
      case 'timestampedLyrics': post('/api/v1/generate/get-timestamped-lyrics', { ...payload }); break;
      case 'generatePersona': post('/api/v1/generate/generate-persona', { ...payload }); break;
      case 'midiGenerate': post('/api/v1/midi/generate', injectCallback({ ...payload }, req)); break;
      case 'midiInfo': if (!taskId) return json({ code: 400, msg: 'taskId required' }, 400); get(`/api/v1/midi/record-info?taskId=${encodeURIComponent(taskId)}`); break;
      default: return json({ code: 400, msg: 'Unknown op' }, 400);
    }

    const res = await fetch(url, init);
    const data = await res.json().catch(() => ({ msg: 'Non-JSON from Kie' }));
    return new Response(JSON.stringify(data), { status: res.status, headers: { 'Content-Type': 'application/json' } });
  } catch (e) {
    console.error('kie-api', e);
    return json({ code: 500, msg: e && e.name === 'AbortError' ? 'Kie request timeout' : e.message || 'Kie failed' }, 500);
  } finally {
    clearTimeout(kill);
  }
}

import { useEffect, useRef, useState } from 'react';
import { Alert, Box, CircularProgress, Typography } from '@mui/material';

/**
 * Live camera barcode / QR reader. The ZXing library is loaded only when the camera is
 * opened, so it costs nothing for people who use a USB scanner. Calls onResult(text) for
 * each new code (the same code is ignored for 2 s so one label isn't counted twice).
 */
const CameraScanner = ({ onResult }) => {
  const video = useRef(null);
  const cb = useRef(onResult);
  const [state, setState] = useState('starting');
  const [error, setError] = useState('');

  useEffect(() => { cb.current = onResult; });

  useEffect(() => {
    let controls;
    let stopped = false;
    let last = { text: '', at: 0 };
    (async () => {
      try {
        const { BrowserMultiFormatReader } = await import('@zxing/browser');
        const reader = new BrowserMultiFormatReader();
        controls = await reader.decodeFromConstraints(
          { video: { facingMode: { ideal: 'environment' } } },
          video.current,
          (result) => {
            if (!result) return;
            const text = result.getText();
            const now = Date.now();
            if (text === last.text && now - last.at < 2000) return;
            last = { text, at: now };
            if (navigator.vibrate) navigator.vibrate(60);
            cb.current?.(text);
          },
        );
        if (stopped) controls.stop(); else setState('live');
      } catch (err) {
        const denied = err?.name === 'NotAllowedError' || err?.name === 'SecurityError';
        const none = err?.name === 'NotFoundError' || err?.name === 'OverconstrainedError';
        setError(denied ? 'Camera access was blocked. Allow the camera for this site, or use a USB scanner / type the code.'
          : none ? 'No camera found on this device. Use a USB scanner or type the code.'
            : 'The camera could not start. Use a USB scanner or type the code.');
        setState('error');
      }
    })();
    return () => { stopped = true; controls?.stop(); };
  }, []);

  if (state === 'error') return <Alert severity="warning">{error}</Alert>;
  return (
    <Box sx={{ position: 'relative', borderRadius: '12px', overflow: 'hidden', bgcolor: '#111', aspectRatio: '4 / 3', maxHeight: 300 }}>
      <video ref={video} muted playsInline style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      <Box sx={{ position: 'absolute', inset: '22% 12%', border: '2px solid rgba(255,255,255,.85)', borderRadius: '10px', boxShadow: '0 0 0 999px rgba(0,0,0,.25)' }} />
      {state === 'starting' && (
        <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: '#fff' }}>
          <CircularProgress size={28} color="inherit" />
        </Box>
      )}
      <Typography sx={{ position: 'absolute', bottom: 8, left: 0, right: 0, textAlign: 'center', color: '#fff', fontSize: 12.5, textShadow: '0 1px 3px #000' }}>
        Point the camera at a barcode or QR code
      </Typography>
    </Box>
  );
};

export default CameraScanner;

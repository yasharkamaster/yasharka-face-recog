import { useEffect, useMemo, useRef, useState } from 'react'
import * as faceapi from 'face-api.js'
import './App.css'

const STORAGE_KEY = 'face-api-saved-labels'
const MODEL_URL = '/models'

function parseSavedFaces() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return []
    }

    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) {
      return []
    }

    return parsed.filter(
      (item) =>
        typeof item?.label === 'string' &&
        Array.isArray(item?.descriptors) &&
        item.descriptors.length > 0,
    )
  } catch {
    return []
  }
}

function App() {
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const streamRef = useRef(null)
  const scanTimerRef = useRef(null)
  const lastSpokenRef = useRef({ label: '', at: 0 })

  const [modelsReady, setModelsReady] = useState(false)
  const [cameraReady, setCameraReady] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [labelInput, setLabelInput] = useState('')
  const [knownFaces, setKnownFaces] = useState(() => parseSavedFaces())
  const [lastRecognition, setLastRecognition] = useState('No match yet.')

  const faceMatcher = useMemo(() => {
    if (!knownFaces.length) {
      return null
    }

    const labeledDescriptors = knownFaces.map(
      (face) =>
        new faceapi.LabeledFaceDescriptors(
          face.label,
          face.descriptors.map((descriptor) => new Float32Array(descriptor)),
        ),
    )

    return new faceapi.FaceMatcher(labeledDescriptors, 0.55)
  }, [knownFaces])

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(knownFaces))
  }, [knownFaces])

  useEffect(() => {
    const loadModels = async () => {
      try {
        setErrorMessage('')
        await Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
          faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
          faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
        ])
        setModelsReady(true)
      } catch {
        setErrorMessage(
          'Could not load Face API models. Make sure model files exist in public/models.',
        )
      }
    }

    loadModels()
  }, [])

  useEffect(() => {
    return () => {
      if (scanTimerRef.current) {
        window.clearInterval(scanTimerRef.current)
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop())
      }
    }
  }, [])

  const startCamera = async () => {
    if (!modelsReady) {
      setErrorMessage('Wait for models to finish loading first.')
      return
    }

    try {
      setErrorMessage('')
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480 },
      })

      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
      }
    } catch {
      setErrorMessage(
        'Could not access webcam. Please allow camera permissions and try again.',
      )
    }
  }

  const handleVideoPlay = () => {
    if (!videoRef.current || !canvasRef.current) {
      return
    }

    setCameraReady(true)
    const displaySize = {
      width: videoRef.current.videoWidth,
      height: videoRef.current.videoHeight,
    }
    faceapi.matchDimensions(canvasRef.current, displaySize)

    if (scanTimerRef.current) {
      window.clearInterval(scanTimerRef.current)
    }

    scanTimerRef.current = window.setInterval(async () => {
      if (!videoRef.current || !canvasRef.current) {
        return
      }

      const detections = await faceapi
        .detectAllFaces(
          videoRef.current,
          new faceapi.TinyFaceDetectorOptions({ inputSize: 416 }),
        )
        .withFaceLandmarks()
        .withFaceDescriptors()

      const resizedDetections = faceapi.resizeResults(detections, displaySize)
      const ctx = canvasRef.current.getContext('2d')
      if (!ctx) {
        return
      }
      ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height)

      faceapi.draw.drawDetections(canvasRef.current, resizedDetections)

      if (!faceMatcher || resizedDetections.length === 0) {
        if (resizedDetections.length === 0) {
          setLastRecognition('No face detected.')
        }
        return
      }

      resizedDetections.forEach((detection) => {
        const bestMatch = faceMatcher.findBestMatch(detection.descriptor)
        const text = bestMatch.toString()
        new faceapi.draw.DrawTextField([text], detection.detection.box.topLeft).draw(
          canvasRef.current,
        )
        setLastRecognition(text)

        const isKnownFace = bestMatch.label !== 'unknown'
        const now = Date.now()
        const canSpeakGreeting =
          isKnownFace &&
          (lastSpokenRef.current.label !== bestMatch.label ||
            now - lastSpokenRef.current.at > 5000)

        if (canSpeakGreeting && 'speechSynthesis' in window) {
          window.speechSynthesis.cancel()
          const utterance = new SpeechSynthesisUtterance(`Hello ${bestMatch.label}`)
          utterance.rate = 1
          utterance.pitch = 1
          window.speechSynthesis.speak(utterance)
          lastSpokenRef.current = { label: bestMatch.label, at: now }
        }
      })
    }, 650)
  }

  const enrollCurrentFace = async () => {
    if (!videoRef.current) {
      return
    }

    const label = labelInput.trim()
    if (!label) {
      setErrorMessage('Enter a label before enrolling.')
      return
    }

    const detection = await faceapi
      .detectSingleFace(videoRef.current, new faceapi.TinyFaceDetectorOptions())
      .withFaceLandmarks()
      .withFaceDescriptor()

    if (!detection) {
      setErrorMessage('No face detected for enrollment. Center your face and try again.')
      return
    }

    const descriptorArray = Array.from(detection.descriptor)
    setKnownFaces((prev) => {
      const existing = prev.find((face) => face.label.toLowerCase() === label.toLowerCase())
      if (existing) {
        return prev.map((face) =>
          face.label.toLowerCase() === label.toLowerCase()
            ? { ...face, descriptors: [...face.descriptors, descriptorArray] }
            : face,
        )
      }

      return [...prev, { label, descriptors: [descriptorArray] }]
    })
    setErrorMessage('')
    setLabelInput('')
  }

  const clearKnownFaces = () => {
    setKnownFaces([])
    setLastRecognition('No match yet.')
    setErrorMessage('')
  }

  return (
    <main className="app-shell">
      <h1>Face Recognition System</h1>
      <p className="subtitle">
        Enroll a face with a name, then let the camera recognize known people in real time.
      </p>

      <section className="controls">
        <button type="button" onClick={startCamera} disabled={!modelsReady}>
          {cameraReady ? 'Camera Running' : 'Start Camera'}
        </button>
        <input
          type="text"
          value={labelInput}
          onChange={(event) => setLabelInput(event.target.value)}
          placeholder="Enter person name"
          disabled={!cameraReady}
        />
        <button type="button" onClick={enrollCurrentFace} disabled={!cameraReady}>
          Enroll Current Face
        </button>
        <button type="button" className="secondary" onClick={clearKnownFaces}>
          Clear Saved Faces
        </button>
      </section>

      <section className="video-wrapper">
        <video ref={videoRef} autoPlay muted playsInline onPlay={handleVideoPlay} />
        <canvas ref={canvasRef} />
      </section>

      <section className="status">
        <p>
          <strong>Models:</strong> {modelsReady ? 'Loaded' : 'Loading...'}
        </p>
        <p>
          <strong>Known profiles:</strong> {knownFaces.length}
        </p>
        <p>
          <strong>Last recognition:</strong> {lastRecognition}
        </p>
        {errorMessage ? <p className="error">{errorMessage}</p> : null}
      </section>
    </main>
  )
}

export default App

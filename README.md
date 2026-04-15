# React Vite Face Recognition App

This app uses `face-api.js` to:

- Load a webcam stream
- Enroll faces with a name
- Recognize enrolled faces in real time
- Persist enrolled profiles in browser `localStorage`

## 1) Install and run

```bash
npm install
npm run dev
```

## 2) Add Face API models

Face models must exist under `public/models`.

Create the folder:

```bash
mkdir public/models
```

Download these model files from [face-api.js weights](https://github.com/justadudewhohacks/face-api.js/tree/master/weights) into `public/models`:

- `tiny_face_detector_model-weights_manifest.json`
- `tiny_face_detector_model-shard1`
- `face_landmark_68_model-weights_manifest.json`
- `face_landmark_68_model-shard1`
- `face_recognition_model-weights_manifest.json`
- `face_recognition_model-shard1`
- `face_recognition_model-shard2`

## 3) Use the app

1. Click **Start Camera** and allow webcam permission.
2. Type a person name.
3. Click **Enroll Current Face** while their face is clearly visible.
4. The recognition label appears live on top of the detected face.

## Notes

- Best accuracy comes from enrolling several snapshots per person.
- Click **Clear Saved Faces** to reset all learned profiles.

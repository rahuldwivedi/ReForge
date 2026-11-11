# ReForge REST API Specification

**Base URL:** `/api/v1`  
**Authentication:** Bearer token (`Authorization: Bearer <token>`)

---

## 1. Authentication Endpoints

### 1.1 Register User
- **Method:** `POST /api/v1/auth/register`
- **Request Body:**
  ```json
  {
    "email": "developer@example.com",
    "password": "StrongPassword123"
  }
  ```
- **Response:** `201 Created`
  ```json
  {
    "user": {
      "id": "6739f1...",
      "email": "developer@example.com",
      "role": "user"
    },
    "token": "header.payload.signature"
  }
  ```
- **Error Codes:** `400 Bad Request` (short password or invalid email), `409 Conflict` (email already exists).

### 1.2 Login User
- **Method:** `POST /api/v1/auth/login`
- **Request Body:**
  ```json
  {
    "email": "developer@example.com",
    "password": "StrongPassword123"
  }
  ```
- **Response:** `200 OK`
  ```json
  {
    "user": {
      "id": "6739f1...",
      "email": "developer@example.com",
      "role": "user"
    },
    "token": "header.payload.signature"
  }
  ```
- **Error Codes:** `401 Unauthorized` (invalid credentials).

### 1.3 Get Current User Profile
- **Method:** `GET /api/v1/me`
- **Headers:** `Authorization: Bearer <token>`
- **Response:** `200 OK`
  ```json
  {
    "user": {
      "id": "6739f1...",
      "email": "developer@example.com",
      "role": "user"
    }
  }
  ```

---

## 2. Capabilities Preflight

### 2.1 Get Engine Capabilities
- **Method:** `GET /api/v1/capabilities`
- **Headers:** None (public preflight endpoint)
- **Response:** `200 OK`
  ```json
  {
    "engine": "REA",
    "engineVersion": "6.9.0",
    "ready": true,
    "supportedFormats": [
      {
        "format": "javascript_bundle",
        "name": "JavaScript / Node Bundle",
        "extension": ".js, .mjs, .cjs",
        "supported": true,
        "description": "Static AST analysis, module exports, dependencies, and external calls.",
        "stageSupport": ["preflight", "analyze", "normalize", "generate", "validate", "export"]
      },
      {
        "format": "electron_asar",
        "name": "Electron Application Archive",
        "extension": ".asar",
        "supported": true,
        "description": "Electron main/renderer entrypoint analysis, IPC channels, and security configs.",
        "stageSupport": ["preflight", "analyze", "normalize", "generate", "validate", "export"]
      },
      {
        "format": "zip_archive",
        "name": "ZIP Source Archive",
        "extension": ".zip",
        "supported": true,
        "description": "Compressed Node.js or JavaScript application workspace with safe extraction checks.",
        "stageSupport": ["preflight", "analyze", "normalize", "generate", "validate", "export"]
      },
      {
        "format": "android_apk",
        "name": "Android Package",
        "extension": ".apk",
        "supported": false,
        "description": "Android reverse engineering not enabled in Phase 2.",
        "stageSupport": []
      }
    ],
    "systemStatus": {
      "dockerAvailable": false,
      "isolationMode": "subprocess_restricted",
      "maxFileSizeMb": 100,
      "externalLlmEnabled": false,
      "redisConnected": true
    }
  }
  ```

---

## 3. Project Management

### 3.1 Create Project
- **Method:** `POST /api/v1/projects`
- **Headers:** `Authorization: Bearer <token>`
- **Request Body:**
  ```json
  {
    "name": "Legacy Billing Modernization",
    "description": "Desktop Electron client analysis",
    "intendedUse": "authorized modernization",
    "targetStack": {
      "frontend": "React",
      "backend": "NestJS",
      "database": "MongoDB"
    }
  }
  ```
- **Response:** `201 Created`

### 3.2 List Projects
- **Method:** `GET /api/v1/projects`
- **Headers:** `Authorization: Bearer <token>`
- **Response:** `200 OK` (returns only projects owned by the authenticated user)

### 3.3 Get Project Details
- **Method:** `GET /api/v1/projects/:id`
- **Headers:** `Authorization: Bearer <token>`
- **Response:** `200 OK` (returns 404 if not found or owned by another tenant)

### 3.4 Delete Project
- **Method:** `DELETE /api/v1/projects/:id`
- **Headers:** `Authorization: Bearer <token>`
- **Response:** `200 OK` (tombstones project and marks status as `tombstoned`)

---

## 4. Source Artifact Intake

### 4.1 Upload Artifact
- **Method:** `POST /api/v1/projects/:projectId/artifacts`
- **Headers:** `Authorization: Bearer <token>`, `Content-Type: multipart/form-data`
- **Form Fields:**
  - `file`: Binary file (max 200MB)
  - `attestation`: JSON string conforming to `AuthorizationAttestationSchema`
- **Attestation Schema:**
  ```json
  {
    "acknowledgedLawfulUse": true,
    "rightsHolderDeclaration": true,
    "intendedPurpose": "authorized_modernization",
    "ipOwnershipAcknowledged": true
  }
  ```
- **Response:** `201 Created`
  ```json
  {
    "artifact": {
      "_id": "673a1...",
      "projectId": "6739f...",
      "originalFilename": "app.asar",
      "sizeBytes": 1420580,
      "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      "detectedFormat": "electron_asar",
      "status": "validated",
      "entryCount": 42,
      "uncompressedSizeBytes": 3520100
    },
    "message": "Source artifact successfully uploaded and verified."
  }
  ```
- **Error Codes:**
  - `400 Bad Request`: Missing attestation, `acknowledgedLawfulUse: false`, path traversal entry, symlink entry, decompression bomb, or unsupported format.
  - `404 Not Found`: Project does not exist or user lacks ownership.

### 4.2 List Project Artifacts
- **Method:** `GET /api/v1/projects/:projectId/artifacts`
- **Headers:** `Authorization: Bearer <token>`
- **Response:** `200 OK`

### 4.3 Download Artifact
- **Method:** `GET /api/v1/projects/:projectId/artifacts/:id/download`
- **Headers:** `Authorization: Bearer <token>`
- **Response:** `200 OK` (binary attachment with `Content-Disposition`)

---

## 5. Background Jobs & Processing

### 5.1 Submit Analysis Job
- **Method:** `POST /api/v1/projects/:projectId/jobs`
- **Headers:** `Authorization: Bearer <token>`
- **Request Body:**
  ```json
  {
    "sourceArtifactId": "673a1...",
    "kind": "analysis.run",
    "idempotencyKey": "run-673a1-1700000000"
  }
  ```
- **Response:** `201 Created`
  ```json
  {
    "job": {
      "jobId": "job-1731849120-abc12",
      "projectId": "6739f...",
      "sourceArtifactId": "673a1...",
      "kind": "analysis.run",
      "status": "queued",
      "stage": "preflight",
      "idempotencyKey": "run-673a1-1700000000",
      "progressPercent": 0,
      "currentMilestone": "Job queued for worker execution"
    },
    "message": "Job successfully submitted to processing queue"
  }
  ```

### 5.2 Cancel Analysis Job
- **Method:** `POST /api/v1/projects/:projectId/jobs/:jobId/cancel`
- **Headers:** `Authorization: Bearer <token>`
- **Response:** `201 Created` (updates job status to `canceled` and removes pending tasks from the BullMQ queue).

### 5.3 Real-Time Job Progress SSE Stream
- **Method:** `GET /api/v1/projects/:projectId/jobs/:jobId/events`
- **Headers:** `Authorization: Bearer <token>`, `Accept: text/event-stream`
- **Stream Format:**
  ```text
  data: {"jobId":"job-123","status":"running","progressPercent":30,"currentMilestone":"Verifying source artifact..."}

  data: {"jobId":"job-123","status":"running","progressPercent":60,"currentMilestone":"Preflight verified format: electron_asar"}

  data: {"jobId":"job-123","status":"completed","progressPercent":100,"currentMilestone":"Intake and capability preflight completed successfully."}
  ```
  The stream automatically closes when the job transitions into a terminal status (`completed`, `failed`, `canceled`).

# Doctor Hospital Workflow Documentation

## Overview
The system has been restructured to support doctor self-registration and hospital invitation workflow. Doctors register independently, and hospital admins invite doctors to join their hospitals. Doctors can accept or reject these invitations.

## Key Changes

### 1. Doctor Model Updated
- **Old**: Doctor required `hospital` field (single hospital, required)
- **New**: Doctor has `hospitals` array with status tracking
  ```javascript
  hospitals: [{ 
    hospital: ObjectId,
    status: 'PENDING' | 'APPROVED' | 'REJECTED',
    joinedAt: Date
  }]
  ```
- Doctors can now work at multiple hospitals
- `user` field is now unique to ensure one doctor profile per user

### 2. New HospitalRequest Model
Tracks hospital invitations to doctors:
- `doctor`: Reference to Doctor
- `hospital`: Reference to Hospital
- `status`: PENDING, ACCEPTED, REJECTED
- `message`: Optional message from hospital admin when inviting
- `rejectionReason`: Optional reason if doctor rejects
- `invitedBy`: Hospital admin who sent the invitation
- `respondedAt`: Response timestamp

### 3. Doctor-Hospital Invitation Flow

#### Step 1: Doctor Self-Registration
**Endpoint**: `POST /api/auth/register-doctor`

**Request**:
```json
{
  "name": "Dr. Sarah Smith",
  "email": "doctor@example.com",
  "password": "doctor123",
  "specialty": "Cardiology",
  "bio": "Experienced cardiologist",
  "availability": [
    {"day": "Monday", "from": "09:00", "to": "17:00"},
    {"day": "Tuesday", "from": "09:00", "to": "17:00"}
  ]
}
```

**Response**: Returns user, doctor profile, and auth token

#### Step 2: Hospital Admin Searches for Doctors
**Endpoint**: `GET /api/hospital-admin/search-doctors?specialty=Cardiology&name=Smith`

Returns list of registered doctors matching search criteria

#### Step 3: Hospital Admin Invites Doctor
**Endpoint**: `POST /api/hospital-admin/invite-doctor`

**Request**:
```json
{
  "doctorId": "doctor_id_here",
  "message": "We would like you to join our hospital. We have excellent facilities."
}
```

**Response**: Creates a HospitalRequest with PENDING status

#### Step 4: Doctor Views Invitations
**Endpoint**: `GET /api/doctor/invitations`

Returns list of invitations (pending, accepted, rejected) with hospital details

#### Step 5a: Doctor Accepts Invitation
**Endpoint**: `PUT /api/doctor/invitations/:id/accept`

- Updates invitation status to ACCEPTED
- Adds hospital to doctor's hospitals array with APPROVED status
- Doctor can now accept appointments at this hospital

#### Step 5b: Doctor Rejects Invitation
**Endpoint**: `PUT /api/doctor/invitations/:id/reject`

**Request**:
```json
{
  "rejectionReason": "I am not available to work at this hospital at this time"
}
```

- Updates invitation status to REJECTED
- Hospital admin can see rejection reason

### 4. Doctor Endpoints

#### Get Profile
`GET /api/doctor/profile`
- Returns doctor with populated hospitals

#### Update Profile
`PUT /api/doctor/profile`
- Can update specialty, bio, availability, avgConsultationMinutes

#### Update Availability
`PUT /api/doctor/availability`
- Update weekly availability schedule

#### Invitation Management
- `GET /api/doctor/invitations` - View all invitations (pending/accepted/rejected)
- `PUT /api/doctor/invitations/:id/accept` - Accept hospital invitation
- `PUT /api/doctor/invitations/:id/reject` - Reject hospital invitation
- `GET /api/doctor/my-hospitals` - View only approved hospitals

### 5. Hospital Admin Endpoints

#### Doctor Invitation Management
- `GET /api/hospital-admin/search-doctors` - Search for doctors to invite
- `POST /api/hospital-admin/invite-doctor` - Invite doctor to join hospital
- `GET /api/hospital-admin/invitations` - List all invitations sent
- `DELETE /api/hospital-admin/invitations/:id` - Cancel pending invitation

#### Doctor Management
- `GET /api/hospital-admin/doctors` - List doctors approved for this hospital
- `POST /api/hospital-admin/doctors` - Legacy: Create doctor directly (auto-approved)

### 6. Patient Endpoints

#### Search Doctors
`GET /api/patient/search-doctors?specialty=Cardiology&hospital=hospital_id`

**Response includes**:
- Doctor details (name, specialty, bio, rating)
- **Availability schedule** (days and times)
- **Approved hospitals** with details
- Average consultation minutes

**Filtering**:
- By specialty (regex search)
- By hospital (only returns doctors approved for that hospital)
- By name (searches user name)

#### Book Appointment
`POST /api/patient/appointments`

**Validation**:
- Checks if doctor is APPROVED for the specified hospital
- Verifies availability schedule
- Checks appointment limits per day
- Prevents duplicate bookings

### 7. Backward Compatibility

The legacy hospital admin method to add doctors directly still works:
- `POST /api/hospital-admin/doctors` creates doctor with auto-approval
- Useful for hospitals that want to directly hire doctors

## Workflow Example

### Scenario: Hospital Invites New Doctor

1. **Doctor Registration**
   ```
   POST /api/auth/register-doctor
   → Creates User (role: DOCTOR) and Doctor profile
   → Doctor has empty hospitals array
   ```

2. **Hospital Admin Searches for Doctors**
   ```
   GET /api/hospital-admin/search-doctors?specialty=Cardiology
   → Views available doctors by specialty or name
   ```

3. **Hospital Admin Invites Doctor**
   ```
   POST /api/hospital-admin/invite-doctor
   → Creates HospitalRequest (status: PENDING)
   → Doctor receives invitation
   ```

4. **Doctor Views Invitations**
   ```
   GET /api/doctor/invitations
   → Sees invitation with hospital details and message
   ```

5. **Doctor Accepts Invitation**
   ```
   PUT /api/doctor/invitations/:id/accept
   → Updates invitation to ACCEPTED
   → Adds hospital to doctor.hospitals with APPROVED status
   ```

6. **Doctor is Now Active at Hospital**
   ```
   GET /api/doctor/my-hospitals
   → Shows approved hospital
   
   Patient can now:
   - Find doctor when searching by hospital
   - Book appointments with doctor at this hospital
   ```

### Scenario: Patient Books Appointment

1. **Patient Searches Doctors**
   ```
   GET /api/patient/search-doctors?hospital=xyz
   → Returns doctors with APPROVED status at hospital XYZ
   → Shows availability: Mon 9-5, Wed 9-5, etc.
   ```

2. **Patient Books Appointment**
   ```
   POST /api/patient/appointments
   {
     "doctor": "doctor_id",
     "hospital": "hospital_xyz",
     "scheduledAt": "2025-11-25T10:00:00Z",
     "notes": "Chest pain consultation"
   }
   
   System validates:
   ✓ Doctor is approved for hospital XYZ
   ✓ Date matches doctor's availability
   ✓ Appointment slots available
   ✓ No duplicate booking
   ```

## Database Changes

### Before
```javascript
Doctor: {
  user: ObjectId (required),
  hospital: ObjectId (required), // Single hospital only
  specialty: String,
  ...
}
```

### After
```javascript
Doctor: {
  user: ObjectId (required, unique),
  hospitals: [{ // Can work at multiple hospitals
    hospital: ObjectId,
    status: 'PENDING' | 'APPROVED' | 'REJECTED',
    joinedAt: Date
  }],
  specialty: String,
  ...
}

HospitalRequest: { // New model
  doctor: ObjectId,
  hospital: ObjectId,
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED',
  message: String, // From hospital admin
  rejectionReason: String, // From doctor if rejected
  invitedBy: ObjectId, // Hospital admin who sent invitation
  respondedAt: Date
}
```

## API Summary

### Auth
- `POST /api/auth/register-doctor` - Doctor self-registration ✨ NEW

### Doctor (requires DOCTOR role)
- `GET /api/doctor/profile`
- `PUT /api/doctor/profile`
- `PUT /api/doctor/availability`
- `GET /api/doctor/invitations` ✨ NEW
- `PUT /api/doctor/invitations/:id/accept` ✨ NEW
- `PUT /api/doctor/invitations/:id/reject` ✨ NEW
- `GET /api/doctor/my-hospitals` ✨ NEW

### Hospital Admin (requires HOSPITAL_ADMIN role)
- `GET /api/hospital-admin/search-doctors` ✨ NEW
- `POST /api/hospital-admin/invite-doctor` ✨ NEW
- `GET /api/hospital-admin/invitations` ✨ NEW
- `DELETE /api/hospital-admin/invitations/:id` ✨ NEW
- `GET /api/hospital-admin/doctors` (updated: filters by approved)

### Patient (requires PATIENT role)
- `GET /api/patient/search-doctors` (updated: returns availability & hospitals)
- `POST /api/patient/appointments` (updated: validates hospital approval)

## Postman Collection Updates

All new endpoints have been added to the Postman collection:
- Auth → "Register Doctor" request
- Doctor folder → 3 new requests for invitation management (list, accept, reject)
- Hospital Admin folder → 4 new requests (search doctors, invite, list invitations, cancel)

Import the updated `MedicoBack.postman_collection.json` to test the new workflow.

## Key Difference from Previous Version

**Previous**: Doctor requests to join → Hospital admin approves/rejects
**Current**: Hospital admin invites doctor → Doctor accepts/rejects

This gives hospitals more control over their medical staff and creates a more professional invitation-based system.

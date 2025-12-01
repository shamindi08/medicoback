# Doctor Coordinator System

## Overview
The Doctor Coordinator system enables hospital staff to manage patient queues, handle delays, and make announcements on behalf of doctors. Coordinators can be assigned to multiple doctors with non-overlapping schedules.

## Features

### 1. Queue Management
- **Start Queue**: Coordinator initiates the daily queue for assigned doctors
- **Real-time Status Updates**: Track patient status (WAITING → CONSULTING → COMPLETED → SKIPPED)
- **Consultation Tracking**: Record consultation start/end times with timestamps

### 2. Delay Management
- **Individual Appointment Delays**: Add delay to specific appointment with email notification
- **Queue-wide Delays**: Apply delay to all waiting appointments in the queue
- **Automatic Recalculation**: Queue positions and predicted times updated after delays

### 3. Announcements
- **Types**: DELAY, CANCELLATION, RESCHEDULE, GENERAL
- **Priority Levels**: LOW, MEDIUM, HIGH, URGENT
- **Patient Notifications**: Automatic email alerts to affected patients
- **Created By**: DOCTOR or DOCTOR_COORDINATOR

### 4. Schedule Management
- **Multi-Doctor Assignment**: One coordinator can manage multiple doctors
- **Schedule Conflict Prevention**: System validates no overlapping schedules across doctors
- **Day-specific Work**: Coordinators work on doctor's queue based on assigned schedule

## Roles & Permissions

### Doctor Coordinator (STAFF role with DOCTOR_COORDINATOR type)
**Can:**
- Start queue for assigned doctors
- Update patient status in queue
- Add delays to appointments or entire queue
- Create announcements on behalf of doctors
- View assigned doctors and their schedules

**Cannot:**
- Manage doctors they're not assigned to
- Work on days not in their schedule
- Assign themselves to doctors (only Hospital Admin can)

### Hospital Admin
**Can:**
- Assign coordinators to doctors with schedules
- Validate schedule conflicts before assignment
- View all coordinators and their assignments

### Doctor
**Can:**
- Cancel appointments (creates CANCELLATION announcement)
- Reschedule appointments (creates RESCHEDULE announcement)
- Make general announcements
- View appointments and queue status

**Auto-notification:**
- Patients receive emails when doctor cancels/reschedules

### Patient
**Can:**
- Delete their own appointments permanently
- Cancel appointments (changes status to CANCELLED, keeps record)

## API Endpoints

### Staff/Coordinator Endpoints (requires STAFF authentication)

#### Start Queue
```http
POST /api/staff/queue/start
Authorization: Bearer <token>
Content-Type: application/json

{
  "doctorId": "doctor_id",
  "date": "2025-11-22"
}
```
**Validates:**
- Coordinator has doctor assigned
- Current day matches coordinator's schedule for that doctor

---

#### Get Queue
```http
GET /api/staff/queue/:doctorId?date=2025-11-22
Authorization: Bearer <token>
```
**Returns:** All appointments sorted by position with queueStatus

---

#### Update Patient Status
```http
PUT /api/staff/appointment/:appointmentId/status
Authorization: Bearer <token>
Content-Type: application/json

{
  "status": "CONSULTING"  // WAITING, CONSULTING, COMPLETED, SKIPPED
}
```
**Tracks:**
- CONSULTING: Sets consultationStartedAt
- COMPLETED: Sets consultationEndedAt, sends email to patient

---

#### Add Appointment Delay
```http
POST /api/staff/appointment/:appointmentId/delay
Authorization: Bearer <token>
Content-Type: application/json

{
  "delayMinutes": 15,
  "reason": "Doctor attending emergency"
}
```
**Result:** Delays single appointment, sends email to patient

---

#### Add Queue Delay
```http
POST /api/staff/queue/delay
Authorization: Bearer <token>
Content-Type: application/json

{
  "doctorId": "doctor_id",
  "date": "2025-11-22",
  "delayMinutes": 30,
  "reason": "Doctor delayed due to traffic"
}
```
**Result:** Delays all WAITING appointments, sends mass email notifications

---

#### Create Announcement
```http
POST /api/staff/announcements
Authorization: Bearer <token>
Content-Type: application/json

{
  "message": "Doctor will be delayed by 30 minutes",
  "type": "DELAY",
  "priority": "HIGH",
  "doctorId": "doctor_id",
  "affectedDate": "2025-11-22"
}
```
**Types:** DELAY, CANCELLATION, RESCHEDULE, GENERAL  
**Priority:** LOW, MEDIUM, HIGH, URGENT

---

#### List Announcements
```http
GET /api/staff/announcements?doctorId=doctor_id
Authorization: Bearer <token>
```

---

#### Get My Doctors
```http
GET /api/staff/my-doctors
Authorization: Bearer <token>
```
**Returns:** List of assigned doctors with schedules

---

### Hospital Admin Endpoints

#### Assign Coordinator
```http
PUT /api/hospital-admin/coordinator/:coordinatorId/assign
Authorization: Bearer <token>
Content-Type: application/json

{
  "doctorAssignments": [
    {
      "doctorId": "doctor_id_1",
      "schedule": [
        { "day": "Monday", "from": "09:00", "to": "17:00" },
        { "day": "Wednesday", "from": "09:00", "to": "17:00" }
      ]
    },
    {
      "doctorId": "doctor_id_2",
      "schedule": [
        { "day": "Tuesday", "from": "09:00", "to": "17:00" },
        { "day": "Thursday", "from": "09:00", "to": "17:00" }
      ]
    }
  ]
}
```
**Validates:**
- All doctors belong to admin's hospital
- No schedule conflicts with other coordinators for the same doctors

---

### Doctor Endpoints

#### Cancel Appointment
```http
DELETE /api/doctor/appointments/:appointmentId/cancel
Authorization: Bearer <token>
Content-Type: application/json

{
  "reason": "Doctor unavailable due to emergency"
}
```
**Result:** Status set to CANCELLED, CANCELLATION announcement created, patient notified

---

#### Reschedule Appointment
```http
PUT /api/doctor/appointments/:appointmentId/reschedule
Authorization: Bearer <token>
Content-Type: application/json

{
  "newScheduledAt": "2025-11-23T10:00:00Z",
  "reason": "Schedule change"
}
```
**Result:** scheduledAt updated, RESCHEDULE announcement created, patient notified

---

#### Make Announcement
```http
POST /api/doctor/announcements
Authorization: Bearer <token>
Content-Type: application/json

{
  "message": "Clinic closed next Monday",
  "type": "GENERAL",
  "priority": "MEDIUM",
  "affectedDate": "2025-11-23"
}
```

---

### Patient Endpoints

#### Cancel Appointment (Soft Delete)
```http
DELETE /api/patient/appointments/:appointmentId/cancel
Authorization: Bearer <token>
```
**Result:** Status set to CANCELLED, record kept, emails sent

---

#### Delete Appointment (Hard Delete)
```http
DELETE /api/patient/appointments/:appointmentId
Authorization: Bearer <token>
```
**Result:** Appointment permanently deleted from database

---

## Database Schema Updates

### Staff Model
```javascript
{
  role: {
    type: String,
    enum: ['RECEPTIONIST', 'LAB_STAFF', 'NURSE', 'DOCTOR_COORDINATOR']
  },
  assignedDoctors: [
    {
      doctor: { type: ObjectId, ref: 'Doctor' },
      schedule: [
        {
          day: { type: String, enum: ['Monday', 'Tuesday', ...] },
          from: String,  // "09:00"
          to: String     // "17:00"
        }
      ]
    }
  ]
}
```

### Announcement Model
```javascript
{
  hospital: { type: ObjectId, ref: 'Hospital' },
  doctor: { type: ObjectId, ref: 'Doctor' },
  type: { type: String, enum: ['DELAY', 'CANCELLATION', 'RESCHEDULE', 'GENERAL'] },
  message: String,
  priority: { type: String, enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] },
  affectedAppointments: [{ type: ObjectId, ref: 'Appointment' }],
  delayMinutes: Number,
  originalDate: Date,
  newDate: Date,
  createdBy: { type: ObjectId, ref: 'User' },
  creatorRole: { type: String, enum: ['DOCTOR', 'DOCTOR_COORDINATOR'] }
}
```

### Appointment Model Updates
```javascript
{
  queueStatus: {
    type: String,
    enum: ['WAITING', 'CONSULTING', 'COMPLETED', 'SKIPPED'],
    default: 'WAITING'
  },
  queueStartedAt: Date,
  consultationStartedAt: Date,
  consultationEndedAt: Date,
  delayMinutes: { type: Number, default: 0 },
  delayReason: String,
  coordinator: { type: ObjectId, ref: 'Staff' }
}
```

## Workflow Examples

### Example 1: Daily Queue Management
1. Coordinator arrives at hospital (8:00 AM)
2. Calls `POST /staff/queue/start` for Doctor A (Monday schedule)
3. Queue initialized, all appointments set to WAITING
4. First patient arrives
5. Coordinator updates: `PUT /appointment/:id/status` → CONSULTING
6. Patient consultation completes
7. Coordinator updates: `PUT /appointment/:id/status` → COMPLETED
8. Repeat for remaining patients

### Example 2: Handling Delays
1. Doctor running 20 minutes late
2. Coordinator calls `POST /staff/queue/delay`:
   ```json
   {
     "doctorId": "doc123",
     "date": "2025-11-22",
     "delayMinutes": 20,
     "reason": "Traffic delay"
   }
   ```
3. All WAITING appointments delayed by 20 minutes
4. Email sent to all affected patients

### Example 3: Doctor Cancels Appointment
1. Doctor needs to cancel appointment for emergency
2. Doctor calls `DELETE /doctor/appointments/:id/cancel`:
   ```json
   {
     "reason": "Medical emergency - please reschedule"
   }
   ```
3. Appointment status → CANCELLED
4. CANCELLATION announcement created
5. Patient receives email notification

### Example 4: Assigning Coordinator
1. Hospital Admin creates coordinator staff member
2. Admin assigns to doctors with schedules:
   ```json
   {
     "doctorAssignments": [
       {
         "doctorId": "doc1",
         "schedule": [
           { "day": "Monday", "from": "09:00", "to": "17:00" },
           { "day": "Wednesday", "from": "09:00", "to": "17:00" }
         ]
       },
       {
         "doctorId": "doc2",
         "schedule": [
           { "day": "Tuesday", "from": "09:00", "to": "17:00" }
         ]
       }
     ]
   }
   ```
3. System validates:
   - Both doctors belong to admin's hospital ✓
   - No other coordinator has doc1 on Monday/Wednesday ✓
   - No other coordinator has doc2 on Tuesday ✓
4. Assignment successful

## Email Notifications

### Templates Used
- **Delay Notification**: `patient_appointment_delayed.html` (individual delay)
- **Queue Delay Notification**: `patient_queue_delayed.html` (mass delay)
- **Cancellation**: `doctor_appointment_cancelled.html` / `patient_appointment_cancelled.html`
- **Reschedule**: `doctor_appointment_rescheduled.html` / `patient_appointment_rescheduled.html`
- **Completed Consultation**: `patient_consultation_completed.html`

## Validation Rules

### Queue Start
- ✓ Coordinator must have doctor assigned in `assignedDoctors`
- ✓ Current day must match schedule for that doctor
- ✓ Cannot start queue if already started

### Schedule Assignment
- ✓ All doctors must belong to hospital admin's hospital
- ✓ No two coordinators can have same doctor on same day
- ✓ Schedule times must be valid (from < to)

### Delay Addition
- ✓ Appointment must be in WAITING status
- ✓ Delay minutes must be > 0
- ✓ Coordinator must have doctor assigned

### Status Update
- ✓ Valid status transitions:
  - WAITING → CONSULTING
  - CONSULTING → COMPLETED
  - WAITING → SKIPPED (if patient doesn't show)

## Testing Checklist

- [ ] Create coordinator staff
- [ ] Assign coordinator to multiple doctors
- [ ] Attempt to assign conflicting schedule (should fail)
- [ ] Start queue for assigned doctor
- [ ] Attempt to start queue for unassigned doctor (should fail)
- [ ] Update patient status WAITING → CONSULTING
- [ ] Update patient status CONSULTING → COMPLETED
- [ ] Add delay to single appointment
- [ ] Add delay to entire queue
- [ ] Create announcement as coordinator
- [ ] Doctor cancels appointment
- [ ] Doctor reschedules appointment
- [ ] Patient deletes appointment
- [ ] Verify all email notifications sent

## Future Enhancements

### Potential Improvements
1. **Queue Analytics**: Track average consultation times per doctor
2. **Auto-skip**: Automatically skip WAITING patients after X minutes
3. **Push Notifications**: Real-time updates via WebSocket/Firebase
4. **Mobile App**: Coordinator mobile app for on-the-go management
5. **Patient Check-in**: QR code or kiosk check-in system
6. **Waiting Room Display**: Real-time queue status on screens
7. **Multi-location**: Coordinator manages doctors across locations
8. **Break Management**: Schedule breaks for doctors (pause queue)

---

## Support
For issues or questions, contact the development team or refer to the main README.md for general setup instructions.

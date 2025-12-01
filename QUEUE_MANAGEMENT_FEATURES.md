# Queue Management Features

## Overview
Enhanced queue management system with doctor arrival tracking, appointment limits, and duplicate booking prevention.

## New Features

### 1. Doctor Arrival Time Tracking

**Purpose**: Queue now starts from the actual doctor arrival time, not the scheduled time.

**Workflow**:
1. Hospital staff sets doctor arrival time when doctor arrives
2. System calculates maximum appointments based on available hours
3. Queue predictions automatically recalculate from arrival time

**API Endpoint**:
```http
POST /api/staff/doctor/:doctorId/arrival
Authorization: Bearer {staffToken}

Request Body:
{
  "arrivalTime": "2025-11-22T09:15:00",  // Required: When doctor actually arrived
  "date": "2025-11-22"                    // Optional: defaults to today
}

Response:
{
  "success": true,
  "data": {
    "message": "Doctor arrival time set and queue updated",
    "doctor": {
      "id": "507f1f77bcf86cd799439011",
      "name": "Dr. Smith",
      "specialty": "Cardiology"
    },
    "schedule": {
      "date": "2025-11-22T00:00:00.000Z",
      "arrivalTime": "2025-11-22T09:15:00.000Z",
      "scheduledStart": "2025-11-22T09:00:00.000Z",
      "scheduledEnd": "2025-11-22T17:00:00.000Z",
      "availableMinutes": 465,              // From arrival to scheduled end
      "maxAppointments": 93,                // Based on 5min avg consultation
      "currentAppointments": 8,
      "canAcceptMore": true
    }
  }
}
```

**Calculation Logic**:
- **Available Minutes** = Scheduled End Time - Actual Arrival Time
- **Max Appointments** = Available Minutes ÷ Average Consultation Minutes
- **Default Avg Consultation**: 5 minutes (configurable per doctor)

**Database Schema** (Doctor Model):
```javascript
dailySchedule: [{
  date: Date,                    // The date (day only)
  arrivalTime: Date,             // Actual arrival time set by staff
  scheduledStartTime: Date,      // Expected start from availability
  scheduledEndTime: Date,        // Expected end from availability
  maxAppointments: Number,       // Calculated based on available hours
  status: String                 // 'NOT_ARRIVED', 'ARRIVED', 'COMPLETED'
}],
avgConsultationMinutes: Number   // Default: 5 minutes
```

---

### 2. Appointment Limit Based on Available Hours

**Purpose**: Prevent overbooking by limiting appointments to doctor's available time.

**How It Works**:

#### Scenario A: Doctor Has Arrived (Arrival Time Set)
```javascript
// Example: Doctor scheduled 9 AM - 5 PM, arrives at 10 AM
Scheduled Hours: 9:00 AM - 5:00 PM (8 hours = 480 minutes)
Actual Arrival: 10:00 AM
Available Time: 10:00 AM - 5:00 PM (7 hours = 420 minutes)
Avg Consultation: 5 minutes
Max Appointments: 420 ÷ 5 = 84 appointments
```

#### Scenario B: Doctor Not Yet Arrived (Future Booking)
```javascript
// Uses scheduled availability to calculate limits
Scheduled Hours: 9:00 AM - 5:00 PM (8 hours = 480 minutes)
Avg Consultation: 5 minutes
Max Appointments: 480 ÷ 5 = 96 appointments
```

**Validation on Booking**:
```javascript
// Patient tries to book appointment
if (currentAppointments >= maxAppointments) {
  throw Error("This doctor's appointment slots are fully booked");
}
```

**Benefits**:
- ✅ Realistic appointment capacity
- ✅ Prevents impossible schedules
- ✅ Automatically adjusts when doctor arrives late
- ✅ Protects patient waiting times

---

### 3. Duplicate Booking Prevention

**Purpose**: One patient can only book one appointment per doctor per day.

**Validation**:
```javascript
// Check before creating appointment
const existingPatientAppointment = await Appointment.findOne({
  patient: patientId,
  doctor: doctorId,
  scheduledAt: { $gte: startOfDay, $lte: endOfDay },
  status: { $in: ['SCHEDULED', 'CONFIRMED'] }
});

if (existingPatientAppointment) {
  throw Error('You already have an appointment with this doctor on this date');
}
```

**Error Response**:
```json
{
  "success": false,
  "message": "You already have an appointment with this doctor on this date. Please choose a different date."
}
```

**Rules**:
- ✅ One appointment per patient per doctor per day
- ✅ Can book with same doctor on different dates
- ✅ Can book with different doctors on same date
- ✅ Cancelled appointments don't count as duplicates

---

### 4. Queue Update Requires Doctor Arrival

**Purpose**: Staff must set arrival time before updating queue.

**Validation**:
```http
PATCH /api/staff/doctor/:doctorId/queue

// If doctor hasn't arrived yet:
{
  "success": false,
  "message": "Doctor has not arrived yet. Please set arrival time first using POST /staff/doctor/:doctorId/arrival"
}
```

**Workflow**:
1. **Step 1**: Staff marks doctor as arrived → `POST /staff/doctor/:doctorId/arrival`
2. **Step 2**: Queue automatically recalculates from arrival time
3. **Step 3**: Staff can update queue progress → `PATCH /staff/doctor/:doctorId/queue`

---

## Complete Workflow Example

### Morning Routine

**1. Doctor Scheduled for 9:00 AM - 5:00 PM**
```javascript
Doctor.availability: [
  { day: "Monday", from: "09:00", to: "17:00" }
]
```

**2. Patients Book Appointments Online**
```http
POST /api/patient/appointments
{
  "doctor": "507f1f77bcf86cd799439011",
  "hospital": "507f1f77bcf86cd799439012",
  "scheduledAt": "2025-11-25T09:00:00Z"
}

Response:
{
  "appointment": {
    "position": 3,                           // 3rd patient
    "predictedStartTime": "2025-11-25T09:10:00Z",  // Estimated: 9 AM + (2 patients × 5 min)
    "predictedWaitMinutes": 10,
    "maxAppointments": 96                    // Based on 8 hours × 12 slots/hour
  }
}
```

**3. Doctor Arrives Late at 9:30 AM**
```http
POST /api/staff/doctor/507f1f77bcf86cd799439011/arrival
{
  "arrivalTime": "2025-11-25T09:30:00Z"
}

Response:
{
  "schedule": {
    "arrivalTime": "2025-11-25T09:30:00Z",
    "availableMinutes": 450,                 // 7.5 hours instead of 8
    "maxAppointments": 90,                   // Reduced from 96
    "currentAppointments": 15,
    "canAcceptMore": true
  }
}

// Queue automatically recalculates:
// - Position 1: 9:30 AM (arrival time)
// - Position 2: 9:35 AM
// - Position 3: 9:40 AM
// All predictions updated in real-time
```

**4. Staff Updates Queue Progress**
```http
PATCH /api/staff/doctor/507f1f77bcf86cd799439011/queue
{
  "currentPatientNumber": 5,    // Doctor is seeing patient #5
  "delayMinutes": 10            // Running 10 minutes behind
}

// ML backend recalculates remaining appointments
// Positions 6-15 get updated predictions
```

**5. Patient Tries to Book Duplicate**
```http
POST /api/patient/appointments
{
  "doctor": "507f1f77bcf86cd799439011",
  "scheduledAt": "2025-11-25T09:00:00Z"
}

Response (Error):
{
  "success": false,
  "message": "You already have an appointment with this doctor on this date. Please choose a different date."
}
```

**6. Patient Tries to Book When Full**
```http
POST /api/patient/appointments
{
  "doctor": "507f1f77bcf86cd799439011",
  "scheduledAt": "2025-11-25T09:00:00Z"
}

Response (Error):
{
  "success": false,
  "message": "This doctor's appointment slots are fully booked for this date. Maximum 90 appointments allowed."
}
```

---

## Benefits

### For Patients
- ✅ **Accurate Wait Times**: Based on actual doctor arrival, not scheduled time
- ✅ **Prevented Overbooking**: Can't book when doctor is fully booked
- ✅ **No Duplicate Bookings**: System prevents accidental double-booking
- ✅ **Real-Time Updates**: Predictions adjust as queue progresses

### For Hospital Staff
- ✅ **Easy Arrival Tracking**: Simple API to mark doctor arrival
- ✅ **Automatic Calculations**: Max appointments calculated automatically
- ✅ **Queue Control**: Update progress and manage delays
- ✅ **Capacity Visibility**: See how many appointments are possible

### For System
- ✅ **Data Integrity**: Prevents impossible schedules
- ✅ **ML Accuracy**: Better predictions with actual arrival times
- ✅ **Resource Management**: Optimal appointment distribution
- ✅ **Compliance**: Enforces business rules automatically

---

## Testing Guide

### Test 1: Set Arrival Time
```bash
# Login as staff
curl -X POST http://localhost:5000/api/staff/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "staff@hospital.com",
    "password": "password123"
  }'

# Set doctor arrival
curl -X POST http://localhost:5000/api/staff/doctor/DOCTOR_ID/arrival \
  -H "Authorization: Bearer STAFF_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "arrivalTime": "2025-11-22T09:15:00"
  }'
```

### Test 2: Prevent Duplicate Booking
```bash
# Book first appointment
curl -X POST http://localhost:5000/api/patient/appointments \
  -H "Authorization: Bearer PATIENT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "doctor": "DOCTOR_ID",
    "hospital": "HOSPITAL_ID",
    "scheduledAt": "2025-11-25T09:00:00Z"
  }'

# Try to book again (should fail)
curl -X POST http://localhost:5000/api/patient/appointments \
  -H "Authorization: Bearer PATIENT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "doctor": "DOCTOR_ID",
    "hospital": "HOSPITAL_ID",
    "scheduledAt": "2025-11-25T10:00:00Z"
  }'
# Expected: Error "You already have an appointment..."
```

### Test 3: Appointment Limit
```bash
# Check doctor's max appointments
curl -X GET http://localhost:5000/api/staff/doctor/DOCTOR_ID/queue \
  -H "Authorization: Bearer STAFF_TOKEN"

# Try to book when full
curl -X POST http://localhost:5000/api/patient/appointments \
  -H "Authorization: Bearer PATIENT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "doctor": "DOCTOR_ID",
    "hospital": "HOSPITAL_ID",
    "scheduledAt": "2025-11-25T09:00:00Z"
  }'
# Expected: Error "appointment slots are fully booked"
```

### Test 4: Queue Update Requires Arrival
```bash
# Try to update queue before arrival (should fail)
curl -X PATCH http://localhost:5000/api/staff/doctor/DOCTOR_ID/queue \
  -H "Authorization: Bearer STAFF_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "currentPatientNumber": 2,
    "delayMinutes": 0
  }'
# Expected: Error "Doctor has not arrived yet"

# Set arrival first
curl -X POST http://localhost:5000/api/staff/doctor/DOCTOR_ID/arrival \
  -H "Authorization: Bearer STAFF_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "arrivalTime": "2025-11-22T09:00:00"
  }'

# Now queue update works
curl -X PATCH http://localhost:5000/api/staff/doctor/DOCTOR_ID/queue \
  -H "Authorization: Bearer STAFF_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "currentPatientNumber": 2,
    "delayMinutes": 0
  }'
# Expected: Success
```

---

## Configuration

### Adjust Average Consultation Time
```javascript
// In Doctor model or via API
doctor.avgConsultationMinutes = 10;  // Change from 5 to 10 minutes
await doctor.save();

// This affects max appointments calculation:
// 8 hours (480 min) ÷ 10 min = 48 appointments (instead of 96)
```

### Customize Availability
```javascript
// Set doctor availability
doctor.availability = [
  { day: "Monday", from: "09:00", to: "17:00" },    // 8 hours
  { day: "Tuesday", from: "10:00", to: "14:00" },   // 4 hours
  { day: "Wednesday", from: "09:00", to: "12:00" }  // 3 hours
];
```

---

## Database Indexes

Ensure these indexes exist for performance:

```javascript
// Appointment model
Appointment.index({ patient: 1, doctor: 1, scheduledAt: 1 });  // Duplicate check
Appointment.index({ doctor: 1, scheduledAt: 1, status: 1 });   // Counting appointments

// Doctor model
Doctor.index({ 'dailySchedule.date': 1 });  // Quick schedule lookup
```

---

## Error Messages

| Error | Reason | Solution |
|-------|--------|----------|
| "You already have an appointment with this doctor on this date" | Patient trying to book duplicate | Choose different date |
| "appointment slots are fully booked for this date" | Max appointments reached | Choose different date or doctor |
| "Doctor is not available on {day}" | Booking on doctor's off day | Check doctor's availability |
| "Doctor has not arrived yet" | Staff updating queue before arrival | Set arrival time first |
| "Invalid queue number" | Invalid position number | Provide valid position (1+) |

---

## Future Enhancements

1. **Emergency Slots**: Reserve slots for urgent cases
2. **Buffer Time**: Add buffer between appointments
3. **Break Times**: Account for lunch breaks
4. **Multi-Day Booking**: Prevent booking too many days in advance
5. **Waitlist**: Auto-fill cancelled slots from waitlist
6. **SMS Notifications**: Alert patients when queue moves faster

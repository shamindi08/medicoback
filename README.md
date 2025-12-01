# MedicoBack

Healthcare Appointment, Lab Test and Pharmacy Booking backend with Express.js, MongoDB, JWT authentication, and email notifications.

## Features

- **Role-Based Access Control**: ADMIN, HOSPITAL_ADMIN, STAFF, DOCTOR, PHARMACY_OWNER, PATIENT
- **Appointments**: Book, reschedule, cancel, confirm attendance
- **Lab Tests**: Request and manage lab tests
- **Pharmacy Management**: Independent pharmacies with stock and medicine management
- **Location-Based Search**: Find nearest pharmacies with geo-queries
- **Email Notifications**: Comprehensive email service with templates
- **ML Integration**: Endpoints for queue management with ML backend
- **Cron Jobs**: Automated low stock warnings

## Quick Start

1. **Copy environment variables**:
   ```powershell
   Copy-Item .env.example .env
   ```
   Edit `.env` with your MongoDB URI, JWT secret, and SMTP credentials.

2. **Install dependencies**:
   ```powershell
   npm install
   ```

3. **Start server**:
   ```powershell
   npm start
   ```
   Or for development with auto-reload:
   ```powershell
   npm run dev
   ```

## Project Structure

```
src/
├── config/          # Configuration and DB connection
├── controllers/     # Route controllers
├── models/          # Mongoose models
├── services/        # Business logic layer
├── middlewares/     # Auth, roles, error handling
├── routes/          # API routes
├── validators/      # Joi validation schemas
├── emails/
│   └── templates/   # Email HTML templates
├── cron/            # Scheduled jobs
└── utils/           # Helper functions
```

## API Endpoints

### Authentication
- `POST /api/auth/register` - Register new user
- `POST /api/auth/login` - Login
- `POST /api/auth/forgot-password` - Request password reset
- `POST /api/auth/reset-password` - Reset password with token

### Admin
- `POST /api/admin/hospitals` - Create hospital
- `GET /api/admin/hospitals` - List hospitals
- `POST /api/admin/pharmacy-owners` - Create pharmacy owner account
- `GET /api/admin/pharmacy-owners` - List pharmacy owners

### Hospital Admin
- `POST /api/hospital-admin/doctors` - Add doctor
- `GET /api/hospital-admin/doctors` - List doctors
- `POST /api/hospital-admin/lab-tests` - Create lab test
- `GET /api/hospital-admin/lab-tests` - List lab tests
- `POST /api/hospital-admin/staff` - Add staff member
- `GET /api/hospital-admin/staff` - List staff
- `GET /api/hospital-admin/appointments` - List appointments
- `PUT /api/hospital-admin/appointments/:id` - Update appointment

### Pharmacy Owner
- `GET /api/pharmacy/profile` - Get pharmacy profile
- `POST /api/pharmacy/profile` - Create/update pharmacy
- `POST /api/pharmacy/medicines` - Add medicine
- `PUT /api/pharmacy/medicines/:id` - Update medicine
- `DELETE /api/pharmacy/medicines/:id` - Delete medicine
- `POST /api/pharmacy/stock` - Add stock
- `PUT /api/pharmacy/stock/:id` - Update stock

### Patient
- `GET /api/patient/search-doctors` - Search doctors
- `POST /api/patient/appointments` - Book appointment
- `GET /api/patient/appointments` - List appointments
- `PUT /api/patient/appointments/:id` - Reschedule appointment
- `DELETE /api/patient/appointments/:id` - Cancel appointment
- `POST /api/patient/appointments/:id/confirm` - Confirm attendance
- `POST /api/patient/lab-tests` - Book lab test
- `GET /api/patient/lab-tests` - List lab tests
- `GET /api/patient/medicine-search` - Search medicines
- `GET /api/patient/pharmacies` - Find nearby pharmacies

### ML Integration
- `POST /api/ml/send-data` - Send appointment data to ML backend
- `POST /api/ml/update-queue` - Update appointment queue from ML

## Email Templates

Email templates are located in `src/emails/templates/` and support variable interpolation using `{{variableName}}` syntax.

## Cron Jobs

- **Low Stock Check**: Runs daily at 2:00 AM to check pharmacy stock levels and send warning emails

## License

MIT

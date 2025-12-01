const nodemailer = require('nodemailer');
const fs = require('fs');
const path = require('path');
const { EMAIL } = require('../config');

class EmailService {
  constructor() {
    this.transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: EMAIL.GMAIL_USER,
        pass: EMAIL.GMAIL_APP_PASSWORD
      }
    });
  }

  async sendEmail(to, subject, templateName, context = {}) {
    try {
      const templatePath = path.join(__dirname, '../emails/templates', templateName);
      let htmlContent = '';

      if (fs.existsSync(templatePath)) {
        htmlContent = fs.readFileSync(templatePath, 'utf-8');
        // Simple template replacement
        for (const key in context) {
          const regex = new RegExp(`{{${key}}}`, 'g');
          htmlContent = htmlContent.replace(regex, context[key] || '');
        }
      } else {
        htmlContent = `<p>${subject}</p><pre>${JSON.stringify(context, null, 2)}</pre>`;
      }

      await this.transporter.sendMail({
        from: EMAIL.FROM,
        to,
        subject,
        html: htmlContent
      });

      console.log(`Email sent to ${to}: ${subject}`);
    } catch (error) {
      console.error('Email sending failed:', error.message);
    }
  }
}

module.exports = new EmailService();

const express = require('express');
const fs = require('fs').promises;
const path = require('path');
const cors = require('cors');
const multer = require('multer');

const app = express();
const PORT = process.env.PORT || 3000;

// Use local file for development
const DATA_FILE = 'schoolData.json';

// Configure multer for file uploads
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, 'uploads/');
    },
    filename: function (req, file, cb) {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + '-' + file.originalname);
    }
});

const upload = multer({ 
    storage: storage,
    limits: {
        fileSize: 10 * 1024 * 1024 // 10MB limit
    },
    fileFilter: function (req, file, cb) {
        // Validate file types
        const allowedTypes = /jpeg|jpg|png|gif|pdf|doc|docx/;
        const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
        const mimetype = allowedTypes.test(file.mimetype);
        
        if (mimetype && extname) {
            return cb(null, true);
        } else {
            cb(new Error('Only images, PDFs, and documents are allowed'));
        }
    }
});

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '.'))); // Serve HTML files
app.use('/uploads', express.static('uploads')); // Serve uploaded files

// Input sanitization function
function sanitizeInput(input) {
    if (typeof input !== 'string') return input;
    return input.trim().replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
}

// Validate date range for attendance
function isValidAttendanceDate(month, year) {
    const currentDate = new Date();
    const currentYear = currentDate.getFullYear();
    const currentMonth = currentDate.getMonth() + 1;
    
    // Allow current year and previous year
    if (year < currentYear - 1 || year > currentYear + 1) {
        return false;
    }
    
    // Don't allow future months in current year
    if (year === currentYear && month > currentMonth) {
        return false;
    }
    
    return true;
}

// Validate roll number format
function isValidRollNumber(rollNumber) {
    return /^\d{1,3}$/.test(rollNumber) && parseInt(rollNumber) > 0;
}

// Ensure uploads directory exists
async function ensureUploadsDir() {
    try {
        await fs.access('uploads');
    } catch (error) {
        await fs.mkdir('uploads');
        console.log('Created uploads directory');
    }
}

// Initialize data file if it doesn't exist
async function initializeData() {
    try {
        await fs.access(DATA_FILE);
        console.log('Data file exists');
    } catch (error) {
        // File doesn't exist, create it
        const initialData = {
            holidays: [],
            paymentDues: {},
            keyInfo: [],
            facultyPosts: {},
            assignments: {},
            assignmentResults: {},
            progressCards: {},
            monthlyAttendance: [],
            history: {
                admin: [],
                faculty: {}
            }
        };
        await fs.writeFile(DATA_FILE, JSON.stringify(initialData, null, 2));
        console.log('Created initial data file');
    }
}

// Read data from JSON file
async function readData() {
    try {
        const data = await fs.readFile(DATA_FILE, 'utf8');
        const parsedData = JSON.parse(data);
        
        // Ensure all required properties exist
        if (!parsedData.holidays) parsedData.holidays = [];
        if (!parsedData.paymentDues) parsedData.paymentDues = {};
        if (!parsedData.keyInfo) parsedData.keyInfo = [];
        if (!parsedData.facultyPosts) parsedData.facultyPosts = {};
        if (!parsedData.assignments) parsedData.assignments = {};
        if (!parsedData.assignmentResults) parsedData.assignmentResults = {};
        if (!parsedData.progressCards) parsedData.progressCards = {};
        if (!parsedData.monthlyAttendance) parsedData.monthlyAttendance = [];
        if (!parsedData.history) parsedData.history = { admin: [], faculty: {} };
        
        return parsedData;
    } catch (error) {
        console.error('Error reading data:', error);
        return { 
            holidays: [], 
            paymentDues: {}, 
            keyInfo: [], 
            facultyPosts: {},
            assignments: {},
            assignmentResults: {},
            progressCards: {},
            monthlyAttendance: [],
            history: {
                admin: [],
                faculty: {}
            }
        };
    }
}

// Write data to JSON file with backup
async function writeData(data) {
    try {
        // Create backup before writing
        try {
            const backupFile = DATA_FILE + '.backup';
            const currentData = await fs.readFile(DATA_FILE, 'utf8');
            await fs.writeFile(backupFile, currentData);
        } catch (backupError) {
            console.log('Could not create backup:', backupError.message);
        }
        
        // Ensure all required properties exist before writing
        if (!data.holidays) data.holidays = [];
        if (!data.paymentDues) data.paymentDues = {};
        if (!data.keyInfo) data.keyInfo = [];
        if (!data.facultyPosts) data.facultyPosts = {};
        if (!data.assignments) data.assignments = {};
        if (!data.assignmentResults) data.assignmentResults = {};
        if (!data.progressCards) data.progressCards = {};
        if (!data.monthlyAttendance) data.monthlyAttendance = [];
        if (!data.history) data.history = { admin: [], faculty: {} };
        
        await fs.writeFile(DATA_FILE, JSON.stringify(data, null, 2));
        return true;
    } catch (error) {
        console.error('Error writing data:', error);
        return false;
    }
}

// Helper function to clean expired posts
function cleanExpiredPosts(data) {
    const now = new Date();
    
    // Clean holidays
    if (data.holidays) {
        data.holidays = data.holidays.filter(post => {
            if (!post.expiryDate) return true;
            return new Date(post.expiryDate) > now;
        });
    }
    
    // Clean payment dues
    if (data.paymentDues) {
        Object.keys(data.paymentDues).forEach(classCode => {
            data.paymentDues[classCode] = data.paymentDues[classCode].filter(post => {
                if (!post.expiryDate) return true;
                return new Date(post.expiryDate) > now;
            });
        });
    }
    
    // Clean key info
    if (data.keyInfo) {
        data.keyInfo = data.keyInfo.filter(post => {
            if (!post.expiryDate) return true;
            return new Date(post.expiryDate) > now;
        });
    }
    
    // Clean faculty posts
    if (data.facultyPosts) {
        Object.keys(data.facultyPosts).forEach(classCode => {
            Object.keys(data.facultyPosts[classCode]).forEach(type => {
                data.facultyPosts[classCode][type] = data.facultyPosts[classCode][type].filter(post => {
                    if (!post.expiryDate) return true;
                    return new Date(post.expiryDate) > now;
                });
            });
        });
    }
    
    // Clean assignments
    if (data.assignments) {
        Object.keys(data.assignments).forEach(classCode => {
            data.assignments[classCode] = data.assignments[classCode].filter(assignment => {
                if (!assignment.expiryDate) return true;
                return new Date(assignment.expiryDate) > now;
            });
        });
    }
    
    return data;
}

// Helper function to add to history
function addToHistory(data, type, userCode, post) {
    if (!data.history) {
        data.history = { admin: [], faculty: {} };
    }
    
    const historyPost = {
        ...post,
        type: type,
        originalDate: post.date || post.postedAt
    };
    
    if (userCode === 'admin') {
        if (!data.history.admin) data.history.admin = [];
        data.history.admin.push(historyPost);
    } else {
        if (!data.history.faculty) data.history.faculty = {};
        if (!data.history.faculty[userCode]) {
            data.history.faculty[userCode] = [];
        }
        data.history.faculty[userCode].push(historyPost);
    }
}

// API Routes

// Get all data
app.get('/api/data', async (req, res) => {
    let data = await readData();
    data = cleanExpiredPosts(data);
    await writeData(data);
    res.json(data);
});

// Get history
app.get('/api/history/:userType/:userCode?', async (req, res) => {
    const { userType, userCode } = req.params;
    const data = await readData();
    
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    
    let history = [];
    
    if (userType === 'admin') {
        history = data.history?.admin || [];
    } else if (userType === 'faculty' && userCode) {
        history = data.history?.faculty?.[userCode] || [];
    }
    
    // Filter to last 30 days and ensure valid date parsing
    const recentHistory = history.filter(post => {
        try {
            const postDate = new Date(post.date || post.originalDate || post.postedAt);
            return postDate >= thirtyDaysAgo;
        } catch (error) {
            console.error('Error parsing date for history item:', post);
            return false;
        }
    });
    
    res.json(recentHistory);
});

// Post Monthly Attendance (Faculty only) - FIXED VERSION
app.post('/api/post-monthly-attendance', async (req, res) => {
    try {
        let { classCode, facultyCode, month, year, studentName, studentRoll, totalWorkingDays, attendedDays } = req.body;
        
        // Sanitize inputs
        classCode = sanitizeInput(classCode);
        facultyCode = sanitizeInput(facultyCode);
        studentName = sanitizeInput(studentName);
        studentRoll = sanitizeInput(studentRoll);
        
        // Validate required fields
        if (!classCode || !facultyCode || !month || !year || !studentName || !studentRoll || 
            totalWorkingDays === undefined || attendedDays === undefined) {
            return res.status(400).json({ error: 'All fields are required' });
        }

        // Validate data types
        month = parseInt(month);
        year = parseInt(year);
        totalWorkingDays = parseInt(totalWorkingDays);
        attendedDays = parseInt(attendedDays);
        
        if (isNaN(month) || isNaN(year) || isNaN(totalWorkingDays) || isNaN(attendedDays)) {
            return res.status(400).json({ error: 'Invalid numeric values provided' });
        }

        // Validate ranges
        if (month < 1 || month > 12) {
            return res.status(400).json({ error: 'Invalid month (1-12)' });
        }
        
        if (year < 2020 || year > 2030) {
            return res.status(400).json({ error: 'Invalid year (2020-2030)' });
        }
        
        if (totalWorkingDays < 1 || totalWorkingDays > 31) {
            return res.status(400).json({ error: 'Total working days must be between 1 and 31' });
        }
        
        if (attendedDays < 0 || attendedDays > totalWorkingDays) {
            return res.status(400).json({ error: 'Days attended cannot be negative or greater than total working days' });
        }

        // Validate date
        if (!isValidAttendanceDate(month, year)) {
            return res.status(400).json({ error: 'Invalid attendance date. Cannot post for future months or years beyond range.' });
        }

        // Validate roll number
        if (!isValidRollNumber(studentRoll)) {
            return res.status(400).json({ error: 'Invalid roll number format. Must be a positive number.' });
        }

        // Validate student name
        if (studentName.length < 2 || studentName.length > 50) {
            return res.status(400).json({ error: 'Student name must be between 2 and 50 characters' });
        }

        const data = await readData();
        
        // Ensure monthlyAttendance is an array
        if (!data.monthlyAttendance) {
            data.monthlyAttendance = [];
        }
        
        const percentage = totalWorkingDays > 0 ? Math.round((attendedDays / totalWorkingDays) * 100) : 0;
        
        const attendanceRecord = {
            id: Date.now() + Math.random(),
            classCode: classCode,
            facultyCode: facultyCode,
            month: month,
            year: year,
            studentName: studentName,
            studentRoll: studentRoll,
            totalWorkingDays: totalWorkingDays,
            attendedDays: attendedDays,
            percentage: percentage,
            postedAt: new Date().toISOString()
        };
        
        // Check if attendance already exists for this student, month, and year
        const existingIndex = data.monthlyAttendance.findIndex(
            record => record.studentRoll === studentRoll && 
                      record.month === month && 
                      record.year === year && 
                      record.classCode === classCode
        );
        
        if (existingIndex >= 0) {
            // Update existing attendance
            data.monthlyAttendance[existingIndex] = attendanceRecord;
        } else {
            // Add new attendance record
            data.monthlyAttendance.push(attendanceRecord);
        }
        
        // Add to history
        const monthNames = ['January', 'February', 'March', 'April', 'May', 'June',
                           'July', 'August', 'September', 'October', 'November', 'December'];
        addToHistory(data, 'monthly-attendance', facultyCode, {
            text: `Monthly attendance posted for ${studentName} (${studentRoll}) - ${monthNames[month-1]} ${year}: ${attendedDays}/${totalWorkingDays} (${percentage}%)`,
            date: attendanceRecord.postedAt
        });
        
        if (await writeData(data)) {
            console.log('Monthly attendance posted:', attendanceRecord);
            res.json({ success: true, record: attendanceRecord });
        } else {
            res.status(500).json({ error: 'Failed to save attendance' });
        }
    } catch (error) {
        console.error('Monthly attendance posting error:', error);
        res.status(500).json({ error: 'Internal server error while posting attendance' });
    }
});

// Get monthly attendance records for a class (Faculty view)
app.get('/api/monthly-attendance/:classCode', async (req, res) => {
    try {
        const { classCode } = req.params;
        const sanitizedClassCode = sanitizeInput(classCode);
        
        if (!sanitizedClassCode) {
            return res.status(400).json({ error: 'Class code is required' });
        }
        
        const data = await readData();
        
        if (!data.monthlyAttendance) data.monthlyAttendance = [];
        
        // Filter attendance records by class
        const classAttendanceRecords = data.monthlyAttendance.filter(record => 
            record.classCode === sanitizedClassCode
        );
        
        // Sort by date (newest first)
        classAttendanceRecords.sort((a, b) => {
            const dateA = new Date(a.year, a.month - 1);
            const dateB = new Date(b.year, b.month - 1);
            return dateB - dateA;
        });
        
        res.json(classAttendanceRecords);
    } catch (error) {
        console.error('Error fetching monthly attendance:', error);
        res.status(500).json({ error: 'Internal server error while fetching attendance' });
    }
});

// Get student's monthly attendance (Student view)
app.get('/api/student-monthly-attendance/:studentCode', async (req, res) => {
    try {
        const { studentCode } = req.params;
        const sanitizedStudentCode = sanitizeInput(studentCode);
        
        if (!sanitizedStudentCode) {
            return res.status(400).json({ error: 'Student code is required' });
        }
        
        const data = await readData();
        
        if (!data.monthlyAttendance) data.monthlyAttendance = [];
        
        // Extract class and roll from student code (222p-1a-10 -> class: 1a, roll: 10)
        const match = sanitizedStudentCode.match(/222p-(\d+[a-z])-(\d+)/i);
        if (!match) {
            return res.status(400).json({ error: 'Invalid student code format' });
        }
        
        const studentClass = match[1].toLowerCase();
        const studentRoll = match[2];
        
        // Filter attendance records by student's roll number and class
        const studentAttendance = data.monthlyAttendance.filter(
            record => record.studentRoll === studentRoll && record.classCode === studentClass
        );
        
        if (studentAttendance.length === 0) {
            return res.status(404).json({ error: 'No attendance records found' });
        }
        
        // Sort by date (newest first)
        studentAttendance.sort((a, b) => {
            const dateA = new Date(a.year, a.month - 1);
            const dateB = new Date(b.year, b.month - 1);
            return dateB - dateA;
        });
        
        res.json(studentAttendance);
    } catch (error) {
        console.error('Error fetching student attendance:', error);
        res.status(500).json({ error: 'Internal server error while fetching student attendance' });
    }
});

// Post holiday (Admin only)
app.post('/api/holidays', upload.single('file'), async (req, res) => {
    try {
        let { text, displayDays } = req.body;
        
        text = sanitizeInput(text);
        
        if (!text) {
            return res.status(400).json({ error: 'Text is required' });
        }

        if (text.length > 1000) {
            return res.status(400).json({ error: 'Text must be less than 1000 characters' });
        }

        const data = await readData();
        const now = new Date();
        const expiryDate = displayDays ? new Date(now.getTime() + (parseInt(displayDays) * 24 * 60 * 60 * 1000)) : null;
        
        const newPost = {
            id: Date.now(),
            text: text,
            date: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }),
            file: req.file ? `/uploads/${req.file.filename}` : null,
            fileName: req.file ? req.file.originalname : null,
            expiryDate: expiryDate
        };
        
        data.holidays.push(newPost);
        addToHistory(data, 'holiday', 'admin', newPost);
        
        if (await writeData(data)) {
            console.log('Holiday posted:', newPost);
            res.json({ success: true, post: newPost });
        } else {
            res.status(500).json({ error: 'Failed to save data' });
        }
    } catch (error) {
        console.error('Error posting holiday:', error);
        res.status(500).json({ error: 'Internal server error while posting holiday' });
    }
});

// Post payment due (Admin only)
app.post('/api/payment-dues', upload.single('file'), async (req, res) => {
    try {
        let { classCode, rollNumbers, text, displayDays } = req.body;
        
        classCode = sanitizeInput(classCode);
        text = sanitizeInput(text);
        
        if (!classCode || !text) {
            return res.status(400).json({ error: 'Class code and text are required' });
        }

        if (text.length > 1000) {
            return res.status(400).json({ error: 'Text must be less than 1000 characters' });
        }

        const data = await readData();
        const now = new Date();
        const expiryDate = displayDays ? new Date(now.getTime() + (parseInt(displayDays) * 24 * 60 * 60 * 1000)) : null;
        
        const newPost = {
            id: Date.now(),
            text: text,
            date: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }),
            file: req.file ? `/uploads/${req.file.filename}` : null,
            fileName: req.file ? req.file.originalname : null,
            rollNumbers: rollNumbers ? rollNumbers.split(',').map(r => sanitizeInput(r.trim())) : [],
            expiryDate: expiryDate
        };

        if (!data.paymentDues[classCode]) {
            data.paymentDues[classCode] = [];
        }
        data.paymentDues[classCode].push(newPost);
        addToHistory(data, 'payment-due', 'admin', newPost);
        
        if (await writeData(data)) {
            console.log('Payment due posted for class', classCode, ':', newPost);
            res.json({ success: true, post: newPost });
        } else {
            res.status(500).json({ error: 'Failed to save data' });
        }
    } catch (error) {
        console.error('Error posting payment due:', error);
        res.status(500).json({ error: 'Internal server error while posting payment due' });
    }
});

// Post key information (Admin only)
app.post('/api/key-info', upload.single('file'), async (req, res) => {
    try {
        let { text, displayDays } = req.body;
        
        text = sanitizeInput(text);
        
        if (!text) {
            return res.status(400).json({ error: 'Text is required' });
        }

        if (text.length > 1000) {
            return res.status(400).json({ error: 'Text must be less than 1000 characters' });
        }

        const data = await readData();
        const now = new Date();
        const expiryDate = displayDays ? new Date(now.getTime() + (parseInt(displayDays) * 24 * 60 * 60 * 1000)) : null;
        
        const newPost = {
            id: Date.now(),
            text: text,
            date: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }),
            file: req.file ? `/uploads/${req.file.filename}` : null,
            fileName: req.file ? req.file.originalname : null,
            expiryDate: expiryDate
        };
        
        data.keyInfo.push(newPost);
        addToHistory(data, 'key-info', 'admin', newPost);
        
        if (await writeData(data)) {
            console.log('Key info posted:', newPost);
            res.json({ success: true, post: newPost });
        } else {
            res.status(500).json({ error: 'Failed to save data' });
        }
    } catch (error) {
        console.error('Error posting key info:', error);
        res.status(500).json({ error: 'Internal server error while posting key info' });
    }
});

// Post faculty message (Faculty only)
app.post('/api/faculty-posts', upload.single('file'), async (req, res) => {
    try {
        let { classCode, type, text, facultyCode, displayDays } = req.body;
        
        classCode = sanitizeInput(classCode);
        type = sanitizeInput(type);
        text = sanitizeInput(text);
        facultyCode = sanitizeInput(facultyCode);
        
        if (!classCode || !type || !text || !facultyCode) {
            return res.status(400).json({ error: 'All fields are required' });
        }

        // Validate type
        if (!['homework', 'assignment', 'subject'].includes(type)) {
            return res.status(400).json({ error: 'Invalid post type' });
        }

        if (text.length > 1000) {
            return res.status(400).json({ error: 'Text must be less than 1000 characters' });
        }

        const data = await readData();
        const now = new Date();
        const expiryDate = displayDays ? new Date(now.getTime() + (parseInt(displayDays) * 24 * 60 * 60 * 1000)) : null;
        
        const newPost = {
            id: Date.now(),
            text: text,
            date: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }),
            faculty: facultyCode,
            file: req.file ? `/uploads/${req.file.filename}` : null,
            fileName: req.file ? req.file.originalname : null,
            expiryDate: expiryDate
        };

        // Initialize class structure if it doesn't exist
        if (!data.facultyPosts[classCode]) {
            data.facultyPosts[classCode] = {
                homework: [],
                assignment: [],
                subject: []
            };
        }

        // Ensure the type array exists
        if (!data.facultyPosts[classCode][type]) {
            data.facultyPosts[classCode][type] = [];
        }

        data.facultyPosts[classCode][type].push(newPost);
        addToHistory(data, `faculty-${type}`, facultyCode, newPost);
        
        if (await writeData(data)) {
            console.log(`Faculty post (${type}) for class ${classCode}:`, newPost);
            res.json({ success: true, post: newPost });
        } else {
            res.status(500).json({ error: 'Failed to save data' });
        }
    } catch (error) {
        console.error('Error posting faculty message:', error);
        res.status(500).json({ error: 'Internal server error while posting faculty message' });
    }
});

// Create assignment (Faculty only)
app.post('/api/create-assignment', async (req, res) => {
    try {
        let { classCode, facultyCode, title, questions, displayDays } = req.body;
        
        classCode = sanitizeInput(classCode);
        facultyCode = sanitizeInput(facultyCode);
        title = sanitizeInput(title);
        
        if (!classCode || !facultyCode || !title || !questions || questions.length === 0) {
            return res.status(400).json({ error: 'All fields are required' });
        }

        if (title.length > 200) {
            return res.status(400).json({ error: 'Title must be less than 200 characters' });
        }

        if (questions.length > 20) {
            return res.status(400).json({ error: 'Maximum 20 questions allowed' });
        }

        // Validate and sanitize questions
        const sanitizedQuestions = questions.map((q, index) => {
            if (!q.question || !q.options || !q.correctAnswer) {
                throw new Error(`Question ${index + 1} is incomplete`);
            }
            
            const sanitizedQuestion = sanitizeInput(q.question);
            if (sanitizedQuestion.length > 500) {
                throw new Error(`Question ${index + 1} is too long (max 500 characters)`);
            }
            
            const sanitizedOptions = {};
            ['a', 'b', 'c', 'd'].forEach(option => {
                if (!q.options[option]) {
                    throw new Error(`Question ${index + 1} is missing option ${option.toUpperCase()}`);
                }
                sanitizedOptions[option] = sanitizeInput(q.options[option]);
                if (sanitizedOptions[option].length > 200) {
                    throw new Error(`Question ${index + 1} option ${option.toUpperCase()} is too long (max 200 characters)`);
                }
            });
            
            if (!['a', 'b', 'c', 'd'].includes(q.correctAnswer)) {
                throw new Error(`Question ${index + 1} has invalid correct answer`);
            }
            
            return {
                question: sanitizedQuestion,
                options: sanitizedOptions,
                correctAnswer: q.correctAnswer
            };
        });

        const data = await readData();
        const now = new Date();
        const expiryDate = displayDays ? new Date(now.getTime() + (parseInt(displayDays) * 24 * 60 * 60 * 1000)) : null;
        
        const assignmentId = Date.now();
        const newAssignment = {
            id: assignmentId,
            title: title,
            classCode: classCode,
            facultyCode: facultyCode,
            questions: sanitizedQuestions,
            date: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }),
            expiryDate: expiryDate,
            isActive: true
        };

        if (!data.assignments[classCode]) {
            data.assignments[classCode] = [];
        }
        
        data.assignments[classCode].push(newAssignment);
        addToHistory(data, 'assignment-created', facultyCode, {
            title: newAssignment.title,
            text: `Assignment created: ${newAssignment.title}`,
            date: newAssignment.date
        });
        
        if (await writeData(data)) {
            console.log('Assignment created:', newAssignment);
            res.json({ success: true, assignment: newAssignment });
        } else {
            res.status(500).json({ error: 'Failed to save assignment' });
        }
    } catch (error) {
        console.error('Error creating assignment:', error);
        res.status(400).json({ error: error.message || 'Internal server error while creating assignment' });
    }
});

// Submit assignment (Student only)
app.post('/api/submit-assignment', async (req, res) => {
    try {
        let { assignmentId, classCode, studentCode, answers } = req.body;
        
        assignmentId = sanitizeInput(assignmentId);
        classCode = sanitizeInput(classCode);
        studentCode = sanitizeInput(studentCode);
        
        if (!assignmentId || !classCode || !studentCode || !answers) {
            return res.status(400).json({ error: 'All fields are required' });
        }

        if (!Array.isArray(answers)) {
            return res.status(400).json({ error: 'Answers must be an array' });
        }

        const data = await readData();
        
        // Find the assignment
        const assignments = data.assignments[classCode] || [];
        const assignment = assignments.find(a => a.id == assignmentId);
        if (!assignment) {
            return res.status(404).json({ error: 'Assignment not found' });
        }

        if (!assignment.isActive) {
            return res.status(400).json({ error: 'Assignment is no longer active' });
        }

        if (answers.length !== assignment.questions.length) {
            return res.status(400).json({ error: 'Number of answers must match number of questions' });
        }

        // Validate answers
        const validAnswers = answers.map((answer, index) => {
            if (!['a', 'b', 'c', 'd'].includes(answer)) {
                throw new Error(`Invalid answer for question ${index + 1}. Must be a, b, c, or d`);
            }
            return answer;
        });

        // Calculate score
        let score = 0;
        const results = assignment.questions.map((question, index) => {
            const studentAnswer = validAnswers[index];
            const isCorrect = studentAnswer === question.correctAnswer;
            if (isCorrect) score++;
            
            return {
                question: question.question,
                options: question.options,
                studentAnswer: studentAnswer,
                correctAnswer: question.correctAnswer,
                isCorrect: isCorrect
            };
        });

        const submission = {
            assignmentId: assignmentId,
            studentCode: studentCode,
            classCode: classCode,
            score: score,
            totalQuestions: assignment.questions.length,
            percentage: Math.round((score / assignment.questions.length) * 100),
            results: results,
            submittedAt: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
        };

        // Store result
        if (!data.assignmentResults[assignmentId]) {
            data.assignmentResults[assignmentId] = [];
        }
        
        // Check if student already submitted
        const existingIndex = data.assignmentResults[assignmentId].findIndex(r => r.studentCode === studentCode);
        if (existingIndex >= 0) {
            data.assignmentResults[assignmentId][existingIndex] = submission;
        } else {
            data.assignmentResults[assignmentId].push(submission);
        }
        
        if (await writeData(data)) {
            console.log('Assignment submitted:', submission);
            res.json({ success: true, submission: submission });
        } else {
            res.status(500).json({ error: 'Failed to save submission' });
        }
    } catch (error) {
        console.error('Error submitting assignment:', error);
        res.status(400).json({ error: error.message || 'Internal server error while submitting assignment' });
    }
});

// Create Progress Card (Faculty only)
app.post('/api/create-progress-card', async (req, res) => {
    try {
        let { classCode, facultyCode, rollNumber, fullName, fatherName, examType, subjects, totalMarks, maxMarks, percentage } = req.body;
        
        classCode = sanitizeInput(classCode);
        facultyCode = sanitizeInput(facultyCode);
        rollNumber = sanitizeInput(rollNumber);
        fullName = sanitizeInput(fullName);
        fatherName = sanitizeInput(fatherName);
        examType = sanitizeInput(examType);
        
        if (!classCode || !facultyCode || !rollNumber || !fullName || !fatherName || !examType) {
            return res.status(400).json({ error: 'All required fields must be provided' });
        }

        // Validate roll number
        if (!isValidRollNumber(rollNumber)) {
            return res.status(400).json({ error: 'Invalid roll number format' });
        }

        // Validate names
        if (fullName.length < 2 || fullName.length > 50) {
            return res.status(400).json({ error: 'Full name must be between 2 and 50 characters' });
        }

        if (fatherName.length < 2 || fatherName.length > 50) {
            return res.status(400).json({ error: 'Father name must be between 2 and 50 characters' });
        }

        // Validate exam type
        const validExamTypes = ['Unit Test 1', 'Unit Test 2', 'Mid Term', 'Final Term', 'Annual'];
        if (!validExamTypes.includes(examType)) {
            return res.status(400).json({ error: 'Invalid exam type' });
        }

        // Validate and sanitize subjects
        const sanitizedSubjects = {};
        if (subjects && typeof subjects === 'object') {
            const validSubjects = ['telugu', 'hindi', 'english', 'mathematics', 'science', 'social'];
            Object.entries(subjects).forEach(([subject, marks]) => {
                if (validSubjects.includes(subject.toLowerCase())) {
                    const numMarks = parseInt(marks);
                    if (!isNaN(numMarks) && numMarks >= 0 && numMarks <= 100) {
                        sanitizedSubjects[subject.toLowerCase()] = numMarks;
                    }
                }
            });
        }

        if (Object.keys(sanitizedSubjects).length === 0) {
            return res.status(400).json({ error: 'At least one valid subject with marks is required' });
        }

        // Calculate totals
        let calculatedTotalMarks = 0;
        let subjectCount = 0;
        Object.values(sanitizedSubjects).forEach(mark => {
            calculatedTotalMarks += mark;
            subjectCount++;
        });
        const calculatedMaxMarks = subjectCount * 100;
        const calculatedPercentage = calculatedMaxMarks > 0 ? Math.round((calculatedTotalMarks / calculatedMaxMarks) * 100) : 0;

        const data = await readData();
        
        const progressCardId = Date.now();
        const newProgressCard = {
            id: progressCardId,
            classCode: classCode,
            facultyCode: facultyCode,
            rollNumber: rollNumber,
            fullName: fullName,
            fatherName: fatherName,
            examType: examType,
            subjects: sanitizedSubjects,
            totalMarks: calculatedTotalMarks,
            maxMarks: calculatedMaxMarks,
            percentage: calculatedPercentage,
            date: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
        };

        if (!data.progressCards[classCode]) {
            data.progressCards[classCode] = [];
        }
        
        // Check if progress card already exists for this student and exam type
        const existingIndex = data.progressCards[classCode].findIndex(
            card => card.rollNumber === rollNumber && card.examType === examType
        );
        
        if (existingIndex >= 0) {
            // Update existing progress card
            data.progressCards[classCode][existingIndex] = newProgressCard;
            console.log('Progress card updated:', newProgressCard);
        } else {
            // Add new progress card
            data.progressCards[classCode].push(newProgressCard);
            console.log('Progress card created:', newProgressCard);
        }
        
        addToHistory(data, 'progress-card', facultyCode, {
            text: `Progress card for ${newProgressCard.fullName} (${newProgressCard.rollNumber}) - ${newProgressCard.examType}: ${newProgressCard.percentage}%`,
            date: newProgressCard.date
        });
        
        if (await writeData(data)) {
            res.json({ success: true, progressCard: newProgressCard });
        } else {
            res.status(500).json({ error: 'Failed to save progress card' });
        }
    } catch (error) {
        console.error('Error creating progress card:', error);
        res.status(500).json({ error: 'Internal server error while creating progress card' });
    }
});

// Get progress cards for class
app.get('/api/progress-cards/:classCode', async (req, res) => {
    try {
        const { classCode } = req.params;
        const sanitizedClassCode = sanitizeInput(classCode);
        
        if (!sanitizedClassCode) {
            return res.status(400).json({ error: 'Class code is required' });
        }
        
        const data = await readData();
        
        if (!data.progressCards) data.progressCards = {};
        if (!data.progressCards[sanitizedClassCode]) data.progressCards[sanitizedClassCode] = [];
        
        const progressCards = data.progressCards[sanitizedClassCode];
        
        // Sort by roll number
        progressCards.sort((a, b) => {
            return parseInt(a.rollNumber) - parseInt(b.rollNumber);
        });
        
        res.json(progressCards);
    } catch (error) {
        console.error('Error fetching progress cards:', error);
        res.status(500).json({ error: 'Internal server error while fetching progress cards' });
    }
});

// Get assignment results (Faculty only)
app.get('/api/assignment-results/:assignmentId', async (req, res) => {
    try {
        const { assignmentId } = req.params;
        const sanitizedAssignmentId = sanitizeInput(assignmentId);
        
        if (!sanitizedAssignmentId) {
            return res.status(400).json({ error: 'Assignment ID is required' });
        }
        
        const data = await readData();
        
        const results = data.assignmentResults[sanitizedAssignmentId] || [];
        
        // Sort by submission date (newest first)
        results.sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt));
        
        res.json(results);
    } catch (error) {
        console.error('Error fetching assignment results:', error);
        res.status(500).json({ error: 'Internal server error while fetching assignment results' });
    }
});

// Get assignments for class
app.get('/api/assignments/:classCode', async (req, res) => {
    try {
        const { classCode } = req.params;
        const sanitizedClassCode = sanitizeInput(classCode);
        
        if (!sanitizedClassCode) {
            return res.status(400).json({ error: 'Class code is required' });
        }
        
        let data = await readData();
        data = cleanExpiredPosts(data);
        
        // Ensure assignments object exists and has the classCode property
        if (!data.assignments) data.assignments = {};
        if (!data.assignments[sanitizedClassCode]) data.assignments[sanitizedClassCode] = [];
        
        const assignments = data.assignments[sanitizedClassCode];
        const activeAssignments = assignments.filter(a => a.isActive);
        
        // Sort by creation date (newest first)
        activeAssignments.sort((a, b) => new Date(b.date) - new Date(a.date));
        
        res.json(activeAssignments);
    } catch (error) {
        console.error('Error fetching assignments:', error);
        res.status(500).json({ error: 'Internal server error while fetching assignments' });
    }
});

// Delete post endpoint
app.delete('/api/posts/:type/:id', async (req, res) => {
    try {
        const { type, id } = req.params;
        const sanitizedType = sanitizeInput(type);
        const sanitizedId = sanitizeInput(id);
        
        if (!sanitizedType || !sanitizedId) {
            return res.status(400).json({ error: 'Type and ID are required' });
        }
        
        const data = await readData();
        
        if (sanitizedType === 'holiday') {
            data.holidays = data.holidays.filter(post => post.id != sanitizedId);
        } else if (sanitizedType === 'keyinfo') {
            data.keyInfo = data.keyInfo.filter(post => post.id != sanitizedId);
        } else {
            return res.status(400).json({ error: 'Invalid post type' });
        }
        
        if (await writeData(data)) {
            res.json({ success: true });
        } else {
            res.status(500).json({ error: 'Failed to delete post' });
        }
    } catch (error) {
        console.error('Error deleting post:', error);
        res.status(500).json({ error: 'Internal server error while deleting post' });
    }
});

// Error handling middleware
app.use((error, req, res, next) => {
    if (error instanceof multer.MulterError) {
        if (error.code === 'LIMIT_FILE_SIZE') {
            return res.status(400).json({ error: 'File too large. Maximum size is 10MB.' });
        }
    }
    
    if (error.message === 'Only images, PDFs, and documents are allowed') {
        return res.status(400).json({ error: error.message });
    }
    
    console.error('Unhandled error:', error);
    res.status(500).json({ error: 'Internal server error' });
});

// Serve HTML files explicitly
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/index.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/schoollogin.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'schoollogin.html'));
});

app.get('/admin.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'admin.html'));
});

app.get('/faculty.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'faculty.html'));
});

app.get('/student.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'student.html'));
});

app.get('/guestlogin.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'guestlogin.html'));
});

// Handle 404 errors
app.use((req, res) => {
    res.status(404).json({ error: 'Route not found' });
});

// Initialize data and start server
async function startServer() {
    try {
        await ensureUploadsDir();
        await initializeData();
        console.log('Data initialized');
        
        app.listen(PORT, () => {
            console.log(`Server running at http://localhost:${PORT}`);
            console.log('Admin code: 222p1a0521');
            console.log('Faculty code format: 222p-1a, 222p-2b, etc.');
            console.log('Student code format: 222p-1a-10, 222p-2b-15, etc.');
            console.log('Monthly attendance system enabled with enhanced validation');
            console.log('File upload security enabled');
            console.log('Input sanitization enabled');
        });
    } catch (error) {
        console.error('Failed to start server:', error);
        process.exit(1);
    }
}

startServer().catch(console.error);
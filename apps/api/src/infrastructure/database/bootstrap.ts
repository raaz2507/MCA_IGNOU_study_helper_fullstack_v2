import { libsqlClient } from "../../config/db.js";

const SCHEMA_STATEMENTS = [
	`PRAGMA foreign_keys = ON`,
	`CREATE TABLE IF NOT EXISTS Program (
		id TEXT PRIMARY KEY,
		code TEXT NOT NULL UNIQUE,
		title TEXT NOT NULL,
		totalSemesters INTEGER NOT NULL DEFAULT 4,
		folderName TEXT NOT NULL,
		visibility TEXT NOT NULL DEFAULT 'ACTIVE',
		active INTEGER NOT NULL DEFAULT 1,
		createdAt TEXT NOT NULL,
		updatedAt TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS Semester (
		id TEXT PRIMARY KEY,
		programId TEXT NOT NULL REFERENCES Program(id) ON DELETE CASCADE,
		number INTEGER NOT NULL,
		title TEXT NOT NULL,
		active INTEGER NOT NULL DEFAULT 1,
		status TEXT NOT NULL DEFAULT 'PUBLISHED',
		createdAt TEXT NOT NULL,
		updatedAt TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS Subject (
		id TEXT PRIMARY KEY,
		programId TEXT NOT NULL REFERENCES Program(id) ON DELETE CASCADE,
		code TEXT NOT NULL UNIQUE,
		title TEXT NOT NULL,
		semester INTEGER NOT NULL,
		type TEXT NOT NULL DEFAULT 'THEORY',
		folderPath TEXT NOT NULL UNIQUE,
		questionBankEnabled INTEGER NOT NULL DEFAULT 0,
		status TEXT NOT NULL DEFAULT 'PUBLISHED',
		createdAt TEXT NOT NULL,
		updatedAt TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS StudyMaterial (
		id TEXT PRIMARY KEY,
		subjectId TEXT NOT NULL REFERENCES Subject(id) ON DELETE CASCADE,
		groupName TEXT NOT NULL,
		title TEXT NOT NULL,
		status TEXT NOT NULL DEFAULT 'PUBLISHED',
		createdAt TEXT NOT NULL,
		updatedAt TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS MaterialVariant (
		id TEXT PRIMARY KEY,
		materialId TEXT NOT NULL REFERENCES StudyMaterial(id) ON DELETE CASCADE,
		language TEXT NOT NULL,
		filePath TEXT NOT NULL,
		checksum TEXT,
		storageProvider TEXT NOT NULL DEFAULT 'github',
		UNIQUE(materialId, language)
	)`,
	`CREATE TABLE IF NOT EXISTS Paper (
		id TEXT PRIMARY KEY,
		subjectId TEXT NOT NULL REFERENCES Subject(id) ON DELETE CASCADE,
		title TEXT NOT NULL,
		session TEXT NOT NULL,
		previewPath TEXT,
		pageCount INTEGER,
		fileSize INTEGER,
		status TEXT NOT NULL DEFAULT 'PUBLISHED',
		createdAt TEXT NOT NULL,
		updatedAt TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS PaperVariant (
		id TEXT PRIMARY KEY,
		paperId TEXT NOT NULL REFERENCES Paper(id) ON DELETE CASCADE,
		language TEXT NOT NULL,
		filePath TEXT NOT NULL,
		checksum TEXT,
		storageProvider TEXT NOT NULL DEFAULT 'github',
		UNIQUE(paperId, language)
	)`,
	`CREATE TABLE IF NOT EXISTS Lecture (
		id TEXT PRIMARY KEY,
		subjectId TEXT NOT NULL REFERENCES Subject(id) ON DELETE CASCADE,
		title TEXT NOT NULL,
		unit TEXT,
		description TEXT,
		url TEXT NOT NULL,
		teacher TEXT,
		language TEXT NOT NULL DEFAULT 'hi',
		sortOrder INTEGER NOT NULL DEFAULT 0,
		active INTEGER NOT NULL DEFAULT 1,
		createdAt TEXT NOT NULL,
		updatedAt TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS LectureRating (
		userId TEXT NOT NULL REFERENCES User(id) ON DELETE CASCADE,
		lectureId TEXT NOT NULL REFERENCES Lecture(id) ON DELETE CASCADE,
		rating INTEGER NOT NULL,
		updatedAt TEXT NOT NULL,
		PRIMARY KEY(userId, lectureId)
	)`,
	`CREATE TABLE IF NOT EXISTS User (
		id TEXT PRIMARY KEY,
		email TEXT UNIQUE,
		username TEXT NOT NULL UNIQUE,
		passwordHash TEXT NOT NULL,
		displayName TEXT NOT NULL,
		role TEXT NOT NULL DEFAULT 'USER',
		status TEXT NOT NULL DEFAULT 'PENDING',
		preferredLanguage TEXT NOT NULL DEFAULT 'en',
		selectedProgramId TEXT REFERENCES Program(id) ON DELETE SET NULL,
		emailVerifiedAt TEXT,
		emailVerificationRequired INTEGER NOT NULL DEFAULT 0,
		emailVerificationTokenHash TEXT UNIQUE,
		emailVerificationExpiresAt TEXT,
		createdAt TEXT NOT NULL,
		updatedAt TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS Session (
		id TEXT PRIMARY KEY,
		tokenHash TEXT NOT NULL UNIQUE,
		userId TEXT NOT NULL REFERENCES User(id) ON DELETE CASCADE,
		expiresAt TEXT NOT NULL,
		createdAt TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS AuditLog (
		id TEXT PRIMARY KEY,
		actorId TEXT REFERENCES User(id) ON DELETE SET NULL,
		action TEXT NOT NULL,
		entityType TEXT NOT NULL,
		entityId TEXT,
		details TEXT,
		createdAt TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS Question (
		id TEXT PRIMARY KEY,
		subjectId TEXT NOT NULL REFERENCES Subject(id) ON DELETE CASCADE,
		canonicalKey TEXT NOT NULL UNIQUE,
		title TEXT NOT NULL,
		questionMd TEXT NOT NULL,
		category TEXT,
		difficulty TEXT,
		marks INTEGER,
		media TEXT,
		status TEXT NOT NULL DEFAULT 'PUBLISHED',
		createdAt TEXT NOT NULL,
		updatedAt TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS QuestionAppearance (
		id TEXT PRIMARY KEY,
		questionId TEXT NOT NULL REFERENCES Question(id) ON DELETE CASCADE,
		session TEXT NOT NULL,
		paperCode TEXT,
		marks INTEGER,
		UNIQUE(questionId, session)
	)`,
	`CREATE TABLE IF NOT EXISTS Answer (
		id TEXT PRIMARY KEY,
		questionId TEXT NOT NULL REFERENCES Question(id) ON DELETE CASCADE,
		language TEXT NOT NULL,
		mode TEXT NOT NULL,
		content TEXT NOT NULL,
		UNIQUE(questionId, language, mode)
	)`,
	`CREATE TABLE IF NOT EXISTS Tag (
		id TEXT PRIMARY KEY,
		slug TEXT NOT NULL UNIQUE,
		label TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS QuestionTag (
		questionId TEXT NOT NULL REFERENCES Question(id) ON DELETE CASCADE,
		tagId TEXT NOT NULL REFERENCES Tag(id) ON DELETE CASCADE,
		PRIMARY KEY(questionId, tagId)
	)`,
	`CREATE TABLE IF NOT EXISTS Progress (
		userId TEXT NOT NULL REFERENCES User(id) ON DELETE CASCADE,
		questionId TEXT NOT NULL REFERENCES Question(id) ON DELETE CASCADE,
		completed INTEGER NOT NULL DEFAULT 0,
		revision INTEGER NOT NULL DEFAULT 0,
		bookmarked INTEGER NOT NULL DEFAULT 0,
		updatedAt TEXT NOT NULL,
		PRIMARY KEY(userId, questionId)
	)`,
	`CREATE TABLE IF NOT EXISTS Banner (
		id TEXT PRIMARY KEY,
		title TEXT NOT NULL,
		description TEXT NOT NULL,
		category TEXT NOT NULL,
		image TEXT,
		detailContent TEXT,
		detailImage TEXT,
		buttonText TEXT,
		buttonUrl TEXT,
		startDate TEXT,
		endDate TEXT,
		priority INTEGER NOT NULL DEFAULT 0,
		active INTEGER NOT NULL DEFAULT 1,
		createdAt TEXT NOT NULL,
		updatedAt TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS Contributor (
		id TEXT PRIMARY KEY,
		name TEXT NOT NULL,
		info TEXT,
		avatar TEXT,
		profileUrl TEXT,
		contributions TEXT,
		sortOrder INTEGER NOT NULL DEFAULT 0,
		active INTEGER NOT NULL DEFAULT 1,
		createdAt TEXT NOT NULL,
		updatedAt TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS AppSetting (
		key TEXT PRIMARY KEY,
		value TEXT NOT NULL,
		updatedAt TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS ConceptProgress (
		userId TEXT NOT NULL REFERENCES User(id) ON DELETE CASCADE,
		subjectCode TEXT NOT NULL REFERENCES Subject(code) ON DELETE CASCADE,
		conceptId TEXT NOT NULL,
		revised INTEGER NOT NULL DEFAULT 0,
		bookmarked INTEGER NOT NULL DEFAULT 0,
		updatedAt TEXT NOT NULL,
		PRIMARY KEY(userId, subjectCode, conceptId)
	)`,
	`CREATE TABLE IF NOT EXISTS AnalyticsVisit (
		id TEXT PRIMARY KEY,
		userId TEXT REFERENCES User(id) ON DELETE SET NULL,
		visitorHash TEXT NOT NULL,
		sessionId TEXT NOT NULL,
		pagePath TEXT NOT NULL,
		referrerSource TEXT NOT NULL,
		deviceType TEXT NOT NULL,
		browser TEXT NOT NULL,
		loggedIn INTEGER NOT NULL DEFAULT 0,
		createdAt TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS Feedback (
		id TEXT PRIMARY KEY,
		userId TEXT REFERENCES User(id) ON DELETE SET NULL,
		mood TEXT NOT NULL,
		message TEXT NOT NULL,
		pagePath TEXT NOT NULL,
		createdAt TEXT NOT NULL
	)`
];

async function ensureColumn(table: string, column: string, definition: string) {
	const cols = await libsqlClient.execute(`PRAGMA table_info(${table})`);
	const exists = cols.rows.some((row) => row.name === column);
	if (!exists) {
		await libsqlClient.execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
	}
}

export async function initializeDatabase() {
	for (const statement of SCHEMA_STATEMENTS) {
		await libsqlClient.execute(statement);
	}
	await ensureColumn("Program", "visibility", "TEXT NOT NULL DEFAULT 'ACTIVE'");
	await ensureColumn("Banner", "detailContent", "TEXT");
	await ensureColumn("Banner", "detailImage", "TEXT");
}

import mysql from 'mysql2/promise';
import { config } from '../src/config/env.js';
import { hashPassword } from '../src/utils/password.js';

async function main() {
  const connection = await mysql.createConnection({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.database
  });

  try {
    const [schoolRows] = await connection.query('SELECT id, code FROM schools');
    const schools = Object.fromEntries(schoolRows.map((row) => [row.code, row.id]));
    if (!schools.SYSU) throw new Error('run migrations first');

    const domains = [
      [schools.SYSU, 'mail.sysu.edu.cn'],
      [schools.SCUT, 'mail.scut.edu.cn'],
      [schools.HITSZ, 'stu.hit.edu.cn']
    ];
    for (const [schoolId, domain] of domains) {
      await connection.execute(
        'INSERT IGNORE INTO school_email_domains (school_id, domain) VALUES (?, ?)',
        [schoolId, domain]
      );
    }

    const users = [
      {
        schoolId: schools.SYSU,
        studentId: '23331000',
        email: 'alice@mail.sysu.edu.cn',
        nickname: '乐乐',
        status: 'active',
        degree: 'bachelor',
        enrollYear: 2024,
        college: '计算机学院',
        bio: '帮一届，是一届～'
      },
      {
        schoolId: schools.SCUT,
        studentId: '20240001',
        email: 'bob@mail.scut.edu.cn',
        nickname: '华工同学',
        status: 'active',
        degree: 'bachelor',
        enrollYear: 2024,
        college: '软件学院',
        bio: '华工 2024 级'
      },
      {
        schoolId: schools.SYSU,
        studentId: '23331001',
        email: 'carol@mail.sysu.edu.cn',
        nickname: '待审核同学',
        status: 'pending',
        degree: 'bachelor',
        enrollYear: 2024,
        college: '数学学院',
        bio: null
      }
    ];

    for (const user of users) {
      const [existing] = await connection.execute('SELECT id FROM users WHERE email = ?', [user.email]);
      if (existing.length) continue;
      const passwordHash = await hashPassword('Student123');
      await connection.execute(
        `INSERT INTO users
          (school_id, student_id, email, nickname, status, password_hash, degree, enroll_year, college, bio)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          user.schoolId,
          user.studentId,
          user.email,
          user.nickname,
          user.status,
          passwordHash,
          user.degree,
          user.enrollYear,
          user.college,
          user.bio
        ]
      );
    }

    const apps = [
      {
        schoolId: schools.SYSU,
        name: '空教室查询',
        tags: JSON.stringify(['学习', '工具']),
        description: '输入节次，列出当前空闲教室，自习不用碰运气。',
        url: 'https://example.com/sysu-empty-room'
      },
      {
        schoolId: schools.SCUT,
        name: '华工企微导航',
        tags: JSON.stringify(['企微导航', '热门']),
        description: '华工办事入口与菜单路径，一查便知。',
        url: 'https://example.com/scut-guide'
      }
    ];
    for (const app of apps) {
      const [existing] = await connection.execute(
        'SELECT id FROM apps WHERE school_id = ? AND name = ?',
        [app.schoolId, app.name]
      );
      if (existing.length) continue;
      const [adminRows] = await connection.execute('SELECT id FROM admin_users ORDER BY id LIMIT 1');
      if (!adminRows.length) continue;
      await connection.execute(
        `INSERT INTO apps (school_id, name, tags, description, download_url, created_by)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [app.schoolId, app.name, app.tags, app.description, app.url, adminRows[0].id]
      );
    }

    const posts = [
      {
        schoolId: schools.SYSU,
        section: 'study',
        title: '高数期中复习小组招人',
        body: '每周三晚图书馆研讨间，用真题库的卷子刷两轮，欢迎加入。'
      },
      {
        schoolId: schools.SCUT,
        section: 'second_hand',
        title: '毕业出二手自行车',
        body: '九成新，骑行一年，可校内自提，价格好商量。'
      }
    ];
    for (const post of posts) {
      const [existing] = await connection.execute(
        'SELECT id FROM posts WHERE school_id = ? AND title = ?',
        [post.schoolId, post.title]
      );
      if (existing.length) continue;
      const [userRows] = await connection.execute(
        'SELECT id FROM users WHERE school_id = ? AND status = ? ORDER BY id LIMIT 1',
        [post.schoolId, 'active']
      );
      if (!userRows.length) continue;
      await connection.execute(
        'INSERT INTO posts (school_id, section, title, body, author_id) VALUES (?, ?, ?, ?, ?)',
        [post.schoolId, post.section, post.title, post.body, userRows[0].id]
      );
    }

    console.log('dev seed completed');
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

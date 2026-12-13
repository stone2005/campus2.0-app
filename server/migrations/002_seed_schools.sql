INSERT IGNORE INTO schools (name, code) VALUES
  ('中山大学', 'SYSU'),
  ('华南理工大学', 'SCUT'),
  ('哈尔滨工业大学（深圳）', 'HITSZ');

INSERT IGNORE INTO school_email_domains (school_id, domain)
SELECT id, 'mail.sysu.edu.cn' FROM schools WHERE code = 'SYSU';

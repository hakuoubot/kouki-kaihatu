// MySQL への接続設定（サーバー・tools のスクリプトで共通）
// クラウドの MySQL は暗号化（SSL）が必要なことが多いので、DB_SSL=true で使う。
// DB_SSL_CA にはサービスの CA 証明書（PEM）の中身を書く（改行は \n でもよい）。
module.exports = (extra = {}) => ({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  charset: 'utf8mb4',
  ...(process.env.DB_SSL === 'true'
    ? { ssl: { rejectUnauthorized: true, ...(process.env.DB_SSL_CA ? { ca: process.env.DB_SSL_CA.replace(/\\n/g, '\n') } : {}) } }
    : {}),
  ...extra,
});

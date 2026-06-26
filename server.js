const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');
const path = require('path');
const multer = require('multer');
const session = require('express-session');
const bcrypt = require('bcrypt');

const app = express();

// ================= CONFIG =================
const ADMIN_USER = 'admin';
const ADMIN_PASS = '123456';

// ================= MIDDLEWARE =================
app.use(cors());
app.use(express.json());

app.use(session({
    secret: 'mlsoldas_secret_key',
    resave: false,
    saveUninitialized: false
}));

app.use('/frontend', express.static(path.join(__dirname, 'frontend')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// ================= MYSQL =================
const db = mysql.createConnection({
    host: 'localhost',
    user: 'root',
    password: '',
    database: 'ml_soldas'
});

db.connect(err => {
    if (err) {
        console.error('❌ Erro MySQL:', err.message);
        return;
    }
    console.log('✅ MySQL conectado!');
});

// ================= PROTEÇÃO =================
function verificarLogin(req, res, next) {
    if (req.session.user) {
        next();
    } else {
        res.status(403).json({ error: 'Acesso negado' });
    }
}

// ================= MULTER =================
const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, 'uploads/'),
    filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname)
});
const upload = multer({ storage });

// ================= LOGIN =================
app.post('/api/login', (req, res) => {
    const { email, password } = req.body;

    // Login Admin fixo
    if (email === ADMIN_USER && password === ADMIN_PASS) {
        req.session.user = { tipo: 'admin' };
        return res.json({ success: true });
    }

    // Login colaborador
    db.query('SELECT * FROM colaboradores WHERE email = ?', [email], async (err, results) => {
        if (err || results.length === 0) {
            return res.status(401).json({ message: 'Login inválido' });
        }

        const colaborador = results[0];
        const senhaValida = await bcrypt.compare(password, colaborador.senha);

        if (!senhaValida) {
            return res.status(401).json({ message: 'Login inválido' });
        }

        req.session.user = {
            id: colaborador.id,
            nome: colaborador.nome,
            tipo: 'colaborador'
        };

        res.json({ success: true });
    });
});

app.get('/api/logout', (req, res) => {
    req.session.destroy(() => {
        res.json({ success: true });
    });
});

// ================= PROJETOS =================

// Criar projeto
app.post('/api/projetos', verificarLogin, upload.single('imagem'), (req, res) => {
    const { titulo, descricao, status } = req.body;
    const imagem = req.file ? req.file.filename : null;

    db.query(
        'INSERT INTO projetos (titulo, descricao, imagem, status) VALUES (?, ?, ?, ?)',
        [titulo, descricao, imagem, status],
        err => {
            if (err) return res.status(500).json({ error: 'Erro ao salvar projeto' });
            res.json({ success: true, message: '✅ Projeto salvo!' });
        }
    );
});

// Listar projetos
app.get('/api/projetos', verificarLogin, (req, res) => {
    db.query(
        'SELECT * FROM projetos WHERE arquivado = FALSE ORDER BY id DESC',
        (err, results) => {
            if (err) return res.status(500).json({ error: 'Erro ao buscar projetos' });
            res.json(results);
        }
    );
});
// Listar projetos arquivados
app.get('/api/projetos/arquivados', verificarLogin, (req, res) => {
    db.query(
        'SELECT * FROM projetos WHERE arquivado = 1',
        (err, results) => {
            if (err) {
                console.error(err);
                return res.status(500).json({ error: 'Erro ao buscar arquivados' });
            }
            res.json(results);
        }
    );
});
// Restaurar projeto
app.put('/api/projetos/:id/restaurar', verificarLogin, (req, res) => {
    db.query(
        'UPDATE projetos SET arquivado = FALSE WHERE id = ?',
        [req.params.id],
        err => {
            if (err) return res.status(500).json({ error: 'Erro ao restaurar projeto' });
            res.json({ success: true, message: '✅ Projeto restaurado!' });
        }
    );
});
// Atualizar projeto
app.put('/api/projetos/:id', verificarLogin, upload.single('imagem'), (req, res) => {
    const { id } = req.params;
    const { titulo, descricao, status } = req.body;
    const imagem = req.file ? req.file.filename : null;

    let sql = `UPDATE projetos SET titulo=?, descricao=?, status=?`;
    let values = [titulo, descricao, status];

    if (imagem) {
        sql += `, imagem=?`;
        values.push(imagem);
    }

    sql += ` WHERE id=?`;
    values.push(id);

    db.query(sql, values, err => {
        if (err) return res.status(500).json({ error: 'Erro ao atualizar projeto' });
        res.json({ success: true, message: '✅ Projeto atualizado!' });
    });
});

// Excluir projeto
app.delete('/api/projetos/:id', verificarLogin, (req, res) => {
    db.query('DELETE FROM projetos WHERE id = ?', [req.params.id], err => {
        if (err) return res.status(500).json({ error: 'Erro ao excluir projeto' });
        res.json({ success: true, message: '✅ Projeto excluído!' });
    });
});

// ================= COLABORADORES =================

// Criar colaborador (com senha criptografada)
app.post('/api/colaboradores', verificarLogin, async (req, res) => {
    const { nome, funcao, telefone, email, senha } = req.body;

    if (!senha) {
        return res.status(400).json({ error: 'Senha é obrigatória' });
    }

    const senhaHash = await bcrypt.hash(senha, 10);

    db.query(
        'INSERT INTO colaboradores (nome, funcao, telefone, email, senha) VALUES (?, ?, ?, ?, ?)',
        [nome, funcao, telefone, email, senhaHash],
        err => {
            if (err) return res.status(500).json({ error: 'Erro ao salvar colaborador' });
            res.json({ success: true, message: '✅ Colaborador cadastrado!' });
        }
    );
});

// Listar colaboradores
app.get('/api/colaboradores', verificarLogin, (req, res) => {
    db.query('SELECT id, nome, funcao, telefone, email FROM colaboradores ORDER BY nome ASC', (err, results) => {
        if (err) return res.status(500).json({ error: 'Erro ao buscar colaboradores' });
        res.json(results);
    });
});

// Excluir colaborador
app.delete('/api/colaboradores/:id', verificarLogin, (req, res) => {
    db.query('DELETE FROM colaboradores WHERE id = ?', [req.params.id], err => {
        if (err) return res.status(500).json({ error: 'Erro ao excluir colaborador' });
        res.json({ success: true, message: '✅ Colaborador excluído!' });
    });
});

// ================= VINCULAR COLABORADOR =================

// Vincular colaborador ao projeto
app.post('/api/projetos/:id/colaboradores', verificarLogin, (req, res) => {
    const { id } = req.params;
    const { colaborador_id } = req.body;

    db.query(
        'INSERT INTO projeto_colaboradores (projeto_id, colaborador_id) VALUES (?, ?)',
        [id, colaborador_id],
        err => {
            if (err) return res.status(500).json({ error: 'Erro ao vincular colaborador' });
            res.json({ success: true });
        }
    );
});

// Listar colaboradores de um projeto
app.get('/api/projetos/:id/colaboradores', verificarLogin, (req, res) => {
    const sql = `
        SELECT c.id, c.nome, c.funcao
        FROM colaboradores c
        JOIN projeto_colaboradores pc ON c.id = pc.colaborador_id
        WHERE pc.projeto_id = ?
    `;

    db.query(sql, [req.params.id], (err, results) => {
        if (err) return res.status(500).json({ error: 'Erro ao buscar colaboradores do projeto' });
        res.json(results);
    });
});

// Remover colaborador do projeto
app.delete('/api/projetos/:projetoId/colaboradores/:colaboradorId', verificarLogin, (req, res) => {
    const { projetoId, colaboradorId } = req.params;

    db.query(
        'DELETE FROM projeto_colaboradores WHERE projeto_id = ? AND colaborador_id = ?',
        [projetoId, colaboradorId],
        err => {
            if (err) return res.status(500).json({ error: 'Erro ao remover colaborador' });
            res.json({ success: true });
        }
    );
});
// Arquivar projeto
app.put('/api/projetos/:id/arquivar', verificarLogin, (req, res) => {
    const { id } = req.params;

    db.query(
        'UPDATE projetos SET arquivado = TRUE WHERE id = ?',
        [id],
        err => {
            if (err) return res.status(500).json({ error: 'Erro ao arquivar projeto' });
            res.json({ success: true, message: '📁 Projeto arquivado!' });
        }
    );
});

// ================= SERVER =================
const PORT = 3001;
app.get('/', (req, res) => {
    res.redirect('/frontend/index.html');
});             
app.listen(PORT, () => {
    console.log(`🚀 Servidor rodando em http://localhost:${PORT}`);
});
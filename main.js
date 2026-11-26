if (!process.env.NODE_ENV) {
    require('dotenv').config();
}
const { logger } = require('./Common/logger');

const cookieParser = require("cookie-parser");
const session = require("express-session");
const qs = require('qs');
const express = require('express');
const app = express();

app.locals.title = 'Osseous Ash';

app.set('query parser', (str) =>
    qs.parse(str, {
        /* custom options */
    })
);
app.use(express.json({ limit: '64kb' }));
app.use(express.raw({ extended: true, limit: '4mb' }));
app.use(express.urlencoded({ extended: true, limit: '4mb' }));

app.use((req, res, next) => {
    req.receivedTime = new Date();
    next();
})

app.use(
    session({
        secret: process.env.JWT_SECRET_KEY || 'none',
        resave: false,
        saveUninitialized: false,
    })
);
app.use(cookieParser({ secret: process.env.JWT_SECRET_KEY }));

// setup sequelize
const sequelize = require('./Common/database');
sequelize.authenticate()
    .then(() => {
        logger.info('Connection has been established successfully.');
    }).catch(err => {
        logger.error(`Unable to connect to the database: ${JSON.stringify(err, null, 4)}`);
        throw err;
    });

// sequelize models
const models = require('./Common/models');

require('./Common/relationships');
const setUpMissingConstraints = require('./Common/relationships').setUpMissingConstraints;
const queryInterface = sequelize.getQueryInterface();

// sync and "on connection" start-up.
const { NODE_ENV } = process.env;
sequelize.sync({ alter: NODE_ENV == 'development'/*, force: true*/ })
    .then(async () => {
        try {
            await setUpMissingConstraints(queryInterface);
        }
        catch (err) {
            logger.error(`Unable to set up missing constraints: ${JSON.stringify(err, null, 4)}`);
            throw err;
        }

        // test users
        try {
            if (NODE_ENV == 'development') {
                logger.info(`create test users for ${NODE_ENV}`);

                const initialUsersTasks = [
                    models.User.unscoped().findOrCreate({
                        where: {
                            ID: '1c69237f-3387-45ff-a98c-540d255f1ea2',
                            Handle: '{{K-g-G-Y-G-g-K alternation|UnderDoug}}',
                            Access: 'Up',
                        },
                    }),
                    models.User.unscoped().findOrCreate({
                        where: {
                            ID: '65e35d2c-920a-4593-8014-f0fe160351a7',
                            Handle: 'books',
                        },
                    }),
                ];
                const initialUsers = {};
                for (let i = 0; i < initialUsersTasks.length; i++) {
                    let [user, created] = await initialUsersTasks[i];
                    let entry = {};
                    initialUsers['user' + i] = created ? user : `[${user.ID}] already present`
                }
                logger.info(JSON.stringify({ users: initialUsers }, null, 4));
            }
        }
        catch (err) {
            logger.warn(`Unable to add test users: ${JSON.stringify(err, null, 4)}`);
        }

        // tidy bones
        try {
            logger.info('Database & tables syncronized!');
            await require('./Bones/controller').tidyAll();
        }
        catch (err) {
            logger.warn(`Unable to tidy the bones: ${JSON.stringify(err, null, 4)}`);
        }
        logger.info('Setup has completed successfully.');
    })
    .catch(err => {
        logger.error(`Unable to perform sequelize.sync: ${JSON.stringify(err, null, 4)}`);
        throw err;
    });

const v1Router = express.Router();

// register routes
require('./User/routes').registerRoutes(v1Router);
require('./Bones/routes').registerRoutes(v1Router);
require('./Report/routes').registerRoutes(v1Router);
require('./BonesInfo/routes').registerRoutes(v1Router);
require('./BonesSpec/routes').registerRoutes(v1Router);
require('./BonesStats/routes').registerRoutes(v1Router);
require('./ModConfig/routes').registerRoutes(v1Router);

app.use('/api/v1', v1Router);

/*
    Move this elsewhere later.
*/

// Middleware to check if the user is authenticated
const isSessionAuthed = (req, res, next) => {
    if (req.session.user) {
        next();
    } else {
        res.redirect("/login");
    }
};

// Routes
app.get("/", (req, res) => {
    res.send("Welcome to the Express.js Session and Cookies Example!");
});

app.get("/login", (req, res) => {
    res.sendFile(__dirname + "/login.html");
});

app.post("/login", express.urlencoded({ extended: true }), async (req, res) => {
    const { User } = require('./Common/models/User');
    const { UserID, password } = req.body;

    const user = await User.scope(User.forPublicWithPasswordScope).findByPk(UserID);

    if (!user) {
        return logger.caught(res, 204, {
            error: `User not found: ${UserID}`,
        });
    }

    const userPassword = user.passwordValue();
    const matchingNoPassword = !password && !userPassword;

    if (!password && !matchingNoPassword) {
        return logger.caught(res, 400, {
            error: 'Missing Password',
        });
    }

    var isValidPassword = matchingNoPassword;
    if (!isValidPassword) {
        isValidPassword = await bcrypt.compare(password, userPassword);
    }

    if (!isValidPassword) {
        return logger.caught(res, 401, {
            error: 'Invalid credentials',
        });
    }

    var newSession = crypto.randomUUID();

    user.update({
        SessionID: newSession
    });

    await user.save({
        fields: ['SessionID'],
    });

    await user.reload();

    // Check if the provided credentials are valid
    if (user) {
        // Store user data in the session
        req.session.user = user.ID;
        res.cookie("sessionId", req.sessionID);

        res.redirect("/profile");
    } else {
        res.send("Invalid credentials. Please try again.");
    }
});

app.get("/profile", isSessionAuthed, (req, res) => {
    // Retrieve user data from the session
    const username = req.session.user;
    res.send(`Welcome, ${username}!
<a href="/logout">Logout</a>`);
});

app.get("/logout", (req, res) => {
    // Destroy the session and redirect to the login page
    req.session.destroy(() => {
        res.clearCookie("sessionId");
        res.redirect("/login");
    });
});

/*
    End: Move this
*/

const getRecordCount = async (model) => {
    return (await model.findAll()).length;
}

app.get('/api/status', async (req, res) => {
    const records = {};
    const receivedTime = req.receivedTime;
    const timestamp = receivedTime?.toISOString()
    // users
    try {
        records.Users = await getRecordCount(models.User);
    }
    catch (err) {
        records.Users = `Error: ${err.message}`;
    }
    // bones
    try {
        records.Bones = await getRecordCount(models.Bones);
    }
    catch (err) {
        records.Bones = `Error: ${err.message}`;
    }
    // reports
    try {
        records.Reports = await getRecordCount(models.Report);
    }
    catch (err) {
        records.Reports = `Error: ${err.message}`;
    }
    // stat categories
    try {
        records.StatCategories = await getRecordCount(models.StatCategory);
    }
    catch (err) {
        records.StatCategories = `Error: ${err.message}`;
    }
    // mod records
    try {
        records.ModRecords = await getRecordCount(models.ModRecord);
    }
    catch (err) {
        records.ModRecords = `Error: ${err.message}`;
    }
    const now = new Date();
    res.status(200).json({
        status: 'Running',
        req: timestamp,
        res: now,
        timeToRespond: `${now - receivedTime} ms`,
        version: 1,
        records: records,
    });
});

// all routes should be above this one.
app.use((err, req, res, next) => {
    try {
        var output = { error: err.message || 'Something went wrong' };
        if (err.status >= 500) {
            output.stack = err.stack;
        }
        logger.caught(res, err.status || 500, output, output.error)
            .send();
    }
    catch (err) {

    }
});

const PORT = process.env.PORT || 8000;
app.listen(PORT, () => {
    logger.info(`Server running on port ${PORT}`);
});
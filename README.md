# SchemaOS

> Automatic database migrations for Sequelize. Generate, preview, and apply migrations directly from your Sequelize models—without writing migration files by hand.

---

## Features

-  Native Sequelize integration
-  Smart schema comparison
-  Automatic SQL migration generation
-  Migration previews before execution
-  Transaction-based migrations
-  Development mode (`schemaos dev`)
-  Clean and beautiful CLI
-  PostgreSQL support (MySQL, SQLite, MSSQL coming soon)

---

# Installation

Install SchemaOS .

```bash
npm install schemaos
```

---

# Project Structure

SchemaOS expects your project to follow a structure similar to the one below.

```
project/
│
├── Models/
│   ├── index.js
│   ├── user.model.js
│   ├── game.model.js
│   ├── move.model.js
│   └── game_players.model.js
│
├── Utils/
│   └── db.js
│
├── migrations/
│
├── migration-entry.js
├── sequelize-migration.config.js
└── package.json
```

---

# Step 1 — Configure Sequelize

Create a file named:

```
Utils/db.js
```

```javascript
import { Sequelize } from 'sequelize';

const sequelize = new Sequelize(
  process.env.POSTGRES_DB || process.env.POSTGRES_NAME,
  process.env.POSTGRES_USER,
  process.env.POSTGRES_PASSWORD,
  {
    host: process.env.POSTGRES_HOST,
    port: parseInt(process.env.POSTGRES_PORT, 10),
    dialect: 'postgres',
    logging: false,
    pool: {
      max: 80,
      min: 10,
      acquire: 30000,
      idle: 10000
    }
  }
);

export default sequelize;
```

---

# Step 2 — Create your Models

Every model should use **the same Sequelize instance**.

Example:

```
Models/user.model.js
```

```javascript
import { DataTypes } from 'sequelize';
import sequelize from '../Utils/db.js';

const user = sequelize.define(
  'users',
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true
    },

    user_age: {
      type: DataTypes.DATE,
      allowNull: false,
      get() {
        const rawValue = this.getDataValue('user_age');
        if (!rawValue) return 25;
        return Math.floor((new Date() - new Date(rawValue)) / 31557600000);
      }
    },

    email: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
      validate: {
        isEmail: true
      }
    },

    username: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true
    },

    level: {
      type: DataTypes.ENUM(
        "novel",
        "moderate",
        "master",
        "grandmaster"
      ),
      allowNull: false,
      defaultValue: "novel"
    },

    location: {
      type: DataTypes.STRING,
      allowNull: true
    }
  },
  {
    freezeTableName: true,
    timestamps: true,
    paranoid: true,
    underscored: true,

    createdAt: "created_at",
    updatedAt: "updated_at",
    deletedAt: "deleted_at",

    defaultScope: {
      attributes: {
        exclude: ["deleted_at"]
      }
    }
  }
);

export default user;
```

---

# Step 3 — Register All Models

Create

```
Models/index.js
```

This file imports every model and defines all associations.

```javascript
import sequelize from '../Utils/db.js';

import user from './user.model.js';
import game from './game.model.js';
import gamePlayers from './game_players.model.js';
import move from './move.model.js';

user.belongsToMany(game, {
  through: gamePlayers,
  foreignKey: 'user_id',
  otherKey: 'game_id'
});

game.belongsToMany(user, {
  through: gamePlayers,
  foreignKey: 'game_id',
  otherKey: 'user_id'
});

user.hasMany(game, {
  foreignKey: 'winner_id',
  as: 'wonGames'
});

game.belongsTo(user, {
  foreignKey: 'winner_id',
  as: 'winner'
});

user.hasMany(move, {
  foreignKey: 'user_id'
});

move.belongsTo(user, {
  foreignKey: 'user_id'
});

game.hasMany(move, {
  foreignKey: 'game_id'
});

move.belongsTo(game, {
  foreignKey: 'game_id'
});

game.hasMany(gamePlayers, {
  foreignKey: 'game_id'
});

gamePlayers.belongsTo(game, {
  foreignKey: 'game_id'
});

user.hasMany(gamePlayers, {
  foreignKey: 'user_id'
});

gamePlayers.belongsTo(user, {
  foreignKey: 'user_id'
});

export {
  user,
  game,
  gamePlayers,
  move
};
```

---

# Step 4 — Create the Migration Entry File

Create

```
migration-entry.js
```

SchemaOS loads this file to initialize Sequelize and register every model before comparing schemas.

```javascript
import sequelize from './Utils/db.js';

import './Models/index.js';

export default sequelize;
```

---

# Step 5 — Create the Configuration File

Create

```
sequelize-migration.config.js
```

```javascript
import dotenv from 'dotenv';

dotenv.config();

export default {

  // File that exports the initialized Sequelize instance
  sequelize: './migration-entry.js',

  // File that registers all models
  models: './Models/index.js',

  // Migration output directory
  migrationsDir: './migrations'

};
```

> **Important**
>
> The `sequelize` property **must point to `migration-entry.js`**, **not** directly to your database connection file.
>
> `migration-entry.js` ensures every model has been registered before SchemaOS begins inspecting your schema.

---

# Generate a Migration

```bash
schemaos generate
```

---

# Apply Migrations

```bash
schemaos apply
```

SchemaOS executes every pending migration inside a database transaction.

---

# Development Mode

The easiest development workflow.

```bash
schemaos dev -- npm run dev
```

SchemaOS will

1. Compare your models
2. Generate migrations
3. Apply migrations
4. Start your application

For example, in `package.json`

```json
{
  "scripts": {
    "dev": "schemaos dev -- nodemon index.js"
  }
}
```

Then simply run

```bash
npm run dev
```

---

# Show Migration Status

```bash
schemaos status
```

---

# Show Migration Plan

Preview operations without generating SQL.

```bash
schemaos plan
```

---

# Validate Migrations

```bash
schemaos validate
```

---

# Roll Back

```bash
schemaos rollback
```

---

# Example Workflow

Modify a Sequelize model.

```javascript
email: {
    type: DataTypes.STRING,
    unique: true
}
```

Generate a migration.

```bash
schemaos generate
```

Review the generated SQL.

Apply it.

```bash
schemaos apply
```

Or simply use

```bash
npm run dev
```

and SchemaOS will do everything automatically.

---

# Requirements

- Node.js 18+
- Sequelize 6 or 7
- PostgreSQL

---

# Roadmap

- ✅ PostgreSQL
- 🚧 MySQL
- 🚧 MariaDB
- 🚧 SQLite
- 🚧 MSSQL
- 🚧 Automatic rollback generation
- 🚧 Schema drift detection
- 🚧 Migration squashing

---

# License

MIT

---

Made with ❤️ for the Sequelize community.
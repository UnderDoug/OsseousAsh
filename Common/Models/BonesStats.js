const { DataTypes, Model, Sequelize, Op } = require('sequelize');
const sequelize = require('./../database');
const { logger } = require('./../logger');
const { DB_DIALECT } = process.env;
const { getUnixTimeValue } = require('../helper-functions')

const isPostgres = DB_DIALECT == 'postgres';

module.exports.BonesStats = class BonesStats extends Model {
    static {
        BonesStats.init(
            {
                ID: {
                    type: DataTypes.UUID,
                    autoIncrement: false,
                    allowNull: false,
                    primaryKey: true,
                    unique: true,
                    references: {
                        model: 'Bones',
                        key: 'ID',
                    },
                    onDelete: 'cascade',
                    onUpdate: 'cascade',
                },
                LastEncountered: {
                    type: DataTypes.BIGINT,
                    autoIncrement: false,
                    allowNull: true,
                },
            },
            {
                defaultScope: {
                    attributes: { exclude: ['createdAt', 'updatedAt'] },
                    include: [
                        {
                            association: 'Stats',
                            attributes: ['StatCategoryName'],
                            include: {
                                association: 'Entries',
                                attributes: ['UserID', 'Value'],
                            },
                        },
                    ],
                },
                scopes: {
                    ofBones(BonesID) {
                        return {
                            where: {
                                ID: { [Op.is]: BonesID },
                            },
                        };
                    },
                },
                sequelize: sequelize,
                paranoid: true,
                freezeTableName: true,
                modelName: 'BonesStats',
            }
        );
    }

    getStatsDictionary(UserID) {
        const stats = this.get('Stats', { plain: true });
        const sanitizedIDMap = {};
        var statI = 0;
        return stats && stats.reduce((stats, stat, index) => {
            var entries = stat.Entries;
            if (UserID) {
                entries = stat.Entries.map(function (entry, index) {
                    var userID = entry.UserID;
                    if (userID != UserID) {
                        if (sanitizedIDMap[entry.UserID] == undefined) {
                            sanitizedIDMap[entry.UserID] = statI++;
                        }
                        userID = sanitizedIDMap[entry.UserID].toString()
                    }
                    return {
                        UserID: userID,
                        Value: entry.Value,
                    };
                });
            }
            stats[stat.StatCategoryName] = entries;
            return stats;
        }, {});
    }

    plainWithStatsDictionary(UserID) {
        return {
            ID: this.get('ID', { plain: true }),
            LastEncountered: this.get('LastEncountered', { plain: true }),
            Stats: this.getStatsDictionary(UserID),
        }
    }

    getAggregatedStatsDictionary() {
        const stats = this.get('Stats', { plain: true });
        return stats && stats.reduce((stats, stat, index) => {
            stats[stat.StatCategoryName] = stat.Entries.reduce(function (value, entry, index) {
                return value + entry.Value;
            }, 0);
            return stats;
        }, {});
    }

    plainWithAggregatedStatsDictionary() {
        return {
            ID: this.get('ID', { plain: true }),
            LastEncountered: this.get('LastEncountered', { plain: true }),
            Stats: this.getAggregatedStatsDictionary(),
        }
    }

    async updateLastEncountered() {
        await this.update({
            LastEncountered: getUnixTimeValue(new Date()),
        });
        await this.reload();
        return this;
    }

    async increment(StatCategory, UserID) {
        const categories = this.get('Categories');

        var bonesStatsCategory;
        for (category in categories) {
            if (category.Category.Name == StatCategory.Name) {
                bonesStatsCategory = category;
                break;
            }
        }
        if (!bonesStatsCategory) {
            bonesStatsCategory = await this.addCategory(StatCategory);
        }
        await bonesStatsCategory.increment(UserID);
        await this.reload();
        return this;
    }
}
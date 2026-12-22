const path = require("path");
require('dotenv').config({ path: path.join(__dirname, '.env') });
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const globalError = require("./middleware/globalError")


const app = express();
const PORT = process.env.PORT || 3000

// Middleware
if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
}
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Database connect + provision the dedicated central PCH depot
const DBconnection = require('./config/DBconfig')
const { ensurePchDepot } = require('./utils/pchDepot')
DBconnection()
  .then(() => ensurePchDepot())
  .catch((err) => console.error(`startup failed: ${err.message}`));

// Routes
const usersRoutes = require("./routes/usersRoutes");
const hospitalsRoutes = require("./routes/hospitalsRoutes");
const stocksRoutes = require("./routes/stocksRoutes");
const lotsRoutes = require("./routes/lotsRoutes");
const drugsRoutes = require("./routes/drugsRoutes");
const stockMovementsRoutes = require("./routes/stockMovementsRoutes");
const transfersRoutes = require("./routes/transfersRoutes");
const needsRoutes = require("./routes/needsRoutes");
const protocolsRoutes = require("./routes/protocolsRoutes");
const statsRoutes = require("./routes/statsRoutes");
app.use("/api/users", usersRoutes);
app.use("/api/hospitals", hospitalsRoutes);
app.use("/api/stocks", stocksRoutes);
app.use("/api/lots", lotsRoutes);
app.use("/api/drugs", drugsRoutes);
app.use("/api/stock-movements", stockMovementsRoutes);
app.use("/api/transfers", transfersRoutes);
app.use("/api/needs", needsRoutes);
app.use("/api/protocols", protocolsRoutes);
app.use("/api/stats", statsRoutes);

// Global error handler   
app.use(globalError);

const server = app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});

// Global error out of express
process.on('unhandledRejection', (err) => {
    console.log(`unhandledRejection found: ${err.name} | ${err.message}`)
    if (server) {
      server.close(() => {
          console.log('shutting down')
          process.exit(1)
      })
    } else {
      process.exit(1)
    }
})
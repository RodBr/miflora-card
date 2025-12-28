// Display version info in browser console (nice touch for debugging and user awareness)
console.info(
    "%c MIFLORA-CARD %c v0.2.0 ",
    "color:#fff;background:#2c7be5;padding:2px 6px;border-radius:3px 0 0 3px",
    "color:#fff;background:#495057;padding:2px 6px;border-radius:0 3px 3px 0"
);

class MifloraCard extends HTMLElement {
    // Configuration displayed in the Lovelace card editor preview.
    // Provides initial placeholder values (title, image, entities) so users can
    // see a sample card before adding their actual sensor entities.
    static getStubConfig() {
        return {title: "Plant", image: "", entities: []};
    }

    constructor() {
        super();
        // Create a shadow DOM to isolate this card’s internal HTML and CSS from the rest of Home Assistant’s UI.
        // This ensures the card’s styles and layout don’t accidentally affect (or get affected by) global dashboard styles,
        // providing a self-contained and predictable visual structure for the custom element.
        this.attachShadow({mode: "open"});

        // Define default icons for MiFlora sensor types.
        this.iconMap = {
            moisture: "mdi:water",
            temperature: "mdi:thermometer",
            intensity: "mdi:white-balance-sunny",
            conductivity: "mdi:leaf",
            battery: "mdi:battery",
            signal_strength: "mdi:signal",
        };

        // Core elements for Home Assistant card container and inner elements.
        this.cardElement = document.createElement("ha-card");
        this.containerElement = document.createElement("div");
        this.styleElement = document.createElement("style");

        // Attach elements to shadow DOM hierarchy.
        this.shadowRoot.append(this.cardElement);
        this.cardElement.append(this.containerElement, this.styleElement);

        // Inject card styles directly into shadow DOM.
        this.styleElement.textContent = `
          :host { display:block; }
          ha-card { position:relative; padding:0; }
    
          .content {
            display:flex;
            align-items:flex-start;
            padding:4px 16px 12px 16px;
            gap:16px;
          }
    
          .sensor-list {
            order:1;
            flex:1 1 0;
            min-width:0;
            display:flex;
            flex-direction:column;
            gap:10px;
          }
    
          .plant-image {
            order:2;
            flex:0 0 auto;
            width:125px;
            aspect-ratio:1 / 1;
            object-fit:cover;
            border-radius:6px;
            align-self:flex-start;
            margin-left:16px;
          }
    
          .sensor-row {
            display:flex;
            align-items:center;
            min-height:28px;
            cursor:pointer;
          }
    
          .sensor-icon {
            margin-right:10px;
            color:var(--state-icon-color, var(--secondary-text-color));
            flex:0 0 auto;
          }
    
          .sensor-name {
            flex:0 1 45%;
            white-space:nowrap;
            overflow:hidden;
            text-overflow:ellipsis;
          }
    
          .sensor-value {
            margin-left:auto;
            white-space:nowrap;
            overflow:hidden;
            text-overflow:ellipsis;
          }
    
          .alert {
            color:var(--error-color, #c32e2e);
          }
    
          @media (max-width:520px){
            .content {
              padding:4px 12px 12px 12px;
              gap:12px;
            }
    
            .plant-image {
              width:84px;
              aspect-ratio:1 / 1;
              border-radius:8px;
              margin-left:12px;
            }
    
            .sensor-name {
              flex-basis:55%;
            }
          }
    `;
    }

    // Called when Lovelace passes the card configuration.
    // Validates required fields, sets up the title and image and triggers the first render
    // so the card structure (sensors and optional plant image) appears in the dashboard.
    setConfig(config) {
        // Basic validation: require at least one entity.
        if (!config?.entities?.length) {
            throw new Error("Define at least one entity in 'entities'.");
        }

        this.config = config;
        this.cardElement.header = config.title || "";

        // Build base HTML structure for sensor list + image.
        this._renderCardContent();

        // Update plant image visibility and source.
        const plantImageElement = this.shadowRoot.getElementById("plantImage");
        if (plantImageElement) {
            if (config.image) {
                plantImageElement.src = `/local/${config.image}`;
                plantImageElement.style.display = "";
            } else {
                plantImageElement.removeAttribute("src");
                plantImageElement.style.display = "none";
            }
        }
    }

    // Called every time Home Assistant updates state data.
    // Rebuilds the sensor list with current values, applies thresholds and alert colors
    // and ensures displayed readings always stay in sync with real sensor entities.
    set hass(hass) {
        if (!this.config) return;

        const cfg = this.config;

        // Optional thresholds to highlight abnormal sensor readings.
        const maxMoisture = parseFloat(cfg.max_moisture ?? Number.POSITIVE_INFINITY);
        const minMoisture = parseFloat(cfg.min_moisture ?? Number.NEGATIVE_INFINITY);
        const minConductivity = parseFloat(cfg.min_conductivity ?? Number.NEGATIVE_INFINITY);
        const minTemperature = parseFloat(cfg.min_termperature ?? cfg.min_temperature ?? Number.NEGATIVE_INFINITY);

        // Clear existing sensor list before re-rendering.
        const sensorContainerElement = this.shadowRoot.getElementById("sensorList");
        sensorContainerElement.innerHTML = "";

        // Iterate through all configured entities and render each row.
        cfg.entities.forEach((entityDef) => {
            const sensorType = entityDef.type;
            const entityId = entityDef.entity;
            const displayName =
                entityDef.name ||
                (sensorType?.charAt(0).toUpperCase() + sensorType?.slice(1)) ||
                entityId;

            const entityState = hass.states[entityId];
            let displayValue = "Invalid Sensor";
            let numericValue = NaN;
            let unit = "";

            if (entityState) {
                unit = entityState.attributes.unit_of_measurement || "";
                numericValue = parseFloat(entityState.state);
                displayValue = isFinite(numericValue) ? `${numericValue}${unit}` : `${entityState.state}`;
            }

            // Pick appropriate Material Design Icon (MDI) for this sensor.
            const icon = this._getIconForSensor(sensorType, isFinite(numericValue) ? numericValue : undefined);

            // Highlight abnormal readings (alert class).
            let valueClass = "sensor-value";
            if (sensorType === "moisture" && (numericValue > maxMoisture || numericValue < minMoisture)) valueClass += " alert";
            if (sensorType === "conductivity" && numericValue < minConductivity) valueClass += " alert";
            if (sensorType === "temperature" && numericValue < minTemperature) valueClass += " alert";

            // --- Build a single sensor row ---
            const rowElement = document.createElement("div");
            rowElement.className = "sensor-row";
            rowElement.addEventListener("click", () => this._showMoreInfo(entityId));

            // Icon column
            const iconElement = document.createElement("ha-icon");
            iconElement.setAttribute("icon", icon);
            const iconWrapper = document.createElement("div");
            iconWrapper.className = "sensor-icon";
            iconWrapper.append(iconElement);

            // Name column
            const nameElement = document.createElement("div");
            nameElement.className = "sensor-name";
            nameElement.textContent = displayName;

            // Value column
            const valueElement = document.createElement("div");
            valueElement.className = valueClass;
            valueElement.textContent = displayValue;

            // Assemble row
            rowElement.append(iconWrapper, nameElement, valueElement);
            sensorContainerElement.append(rowElement);
        });
    }

    // Creates the base HTML layout for the card content.
    // Inserts a container for sensor rows and an optional plant image on the right side.
    _renderCardContent() {
        this.containerElement.innerHTML = `
      <div class="content">
        <div id="sensorList" class="sensor-list" role="list"></div>
        <img class="plant-image" id="plantImage" alt="Plant image">
      </div>
    `;
    }

    // Opens the built-in Home Assistant "more info" popup for a specific entity.
    // Triggered when the user clicks a sensor row in the card.
    _showMoreInfo(entityId) {
        const event = new Event("hass-more-info", {bubbles: true, composed: true});
        event.detail = {entityId};
        this.dispatchEvent(event);
    }

    // Selects the proper Material Design icon for each sensor type.
    // Handles special logic for battery levels (charging, low, etc.) to show correct variants.
    _getIconForSensor(sensorType, value) {
        const baseIcon = this.iconMap[sensorType] || "mdi:help-circle";

        if (sensorType === "battery" && typeof value === "number") {
            if (value <= 5) return "mdi:battery-alert";
            if (value < 95) {
                const step = Math.max(10, Math.min(90, Math.round((value / 10) - 0.01) * 10));
                return `mdi:battery-${step}`;
            }
        }

        return baseIcon;
    }

    // Returns a size estimate used by Lovelace to calculate grid layout height.
    // Helps Home Assistant decide how much vertical space the card should occupy.
    getCardSize() {
        return 2;
    }
}

// Register the custom element with Home Assistant frontend.
customElements.define("miflora-card", MifloraCard);
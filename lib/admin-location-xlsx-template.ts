"use client";

import { adminApi } from "@/lib/admin-api";

type CountryOption = {
  id: string;
  name: string;
  isActive?: boolean;
};

type StateOption = {
  name: string;
  countryId: string;
  isActive?: boolean;
};

type CityOption = {
  name: string;
  state: string;
  countryId: string;
  isActive?: boolean;
};

type LocationTemplateOptions = {
  headers: string[];
  sampleRow: string[];
  fileName: string;
};

const FIRST_DATA_ROW = 2;
const TEMPLATE_ROW_COUNT = 1000;
const LOCATION_SHEET_NAME = "LocationData";

function normalized(value: string): string {
  return value.trim().toLocaleLowerCase();
}

function excelColumnName(columnNumber: number): string {
  let number = columnNumber;
  let name = "";
  while (number > 0) {
    const remainder = (number - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    number = Math.floor((number - 1) / 26);
  }
  return name;
}

function triggerDownload(fileName: string, data: ArrayBuffer): void {
  const blob = new Blob([data], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export async function downloadAdminLocationXlsxTemplate({
  headers,
  sampleRow,
  fileName,
}: LocationTemplateOptions): Promise<void> {
  const normalizeHeader = (header: string) => header.trim().toLocaleLowerCase();
  const countryIndex = headers.findIndex((header) => normalizeHeader(header) === "country");
  const stateIndex = headers.findIndex((header) => normalizeHeader(header) === "state");
  const cityIndex = headers.findIndex((header) => normalizeHeader(header) === "city");

  if (countryIndex < 0 || stateIndex < 0 || cityIndex < 0) {
    throw new Error("This template needs country, state, and city columns for location dropdowns.");
  }

  const [countries, states, cities] = await Promise.all([
    adminApi<CountryOption[]>("/countries"),
    adminApi<StateOption[]>("/states"),
    adminApi<CityOption[]>("/cities"),
  ]);

  const activeCountries = countries
    .filter((country) => country.isActive !== false && country.name.trim())
    .sort((left, right) => left.name.localeCompare(right.name));

  if (activeCountries.length === 0) {
    throw new Error("There are no active countries available for the template.");
  }

  const stateNamesByCountry = new Map<string, Map<string, string>>();
  const cityNamesByCountryState = new Map<string, Map<string, Map<string, string>>>();

  for (const country of activeCountries) {
    stateNamesByCountry.set(country.id, new Map());
    cityNamesByCountryState.set(country.id, new Map());
  }

  for (const state of states) {
    if (state.isActive === false || !state.name.trim()) continue;
    const stateNames = stateNamesByCountry.get(state.countryId);
    if (!stateNames) continue;
    stateNames.set(normalized(state.name), state.name.trim());
  }

  for (const city of cities) {
    if (city.isActive === false || !city.name.trim() || !city.state.trim()) continue;
    const stateNames = stateNamesByCountry.get(city.countryId);
    const cityGroups = cityNamesByCountryState.get(city.countryId);
    if (!stateNames || !cityGroups) continue;

    const stateKey = normalized(city.state);
    if (!stateNames.has(stateKey)) stateNames.set(stateKey, city.state.trim());

    let names = cityGroups.get(stateKey);
    if (!names) {
      names = new Map<string, string>();
      cityGroups.set(stateKey, names);
    }
    names.set(normalized(city.name), city.name.trim());
  }

  const workbookModule = await import("exceljs");
  const excelJs =
    (workbookModule as unknown as { default?: typeof workbookModule }).default ?? workbookModule;
  const workbook = new excelJs.Workbook();
  workbook.creator = "Biz Admin";
  workbook.created = new Date();

  // Keep the import sheet first: the backend reads the first worksheet.
  const importSheet = workbook.addWorksheet("Import");
  const locationSheet = workbook.addWorksheet(LOCATION_SHEET_NAME);
  locationSheet.state = "veryHidden";

  const locationCountryColumn = 1;
  activeCountries.forEach((country, index) => {
    locationSheet.getCell(FIRST_DATA_ROW + index, locationCountryColumn).value = country.name;
  });
  const countryListEndRow = FIRST_DATA_ROW + activeCountries.length - 1;
  workbook.definedNames.add(
    LOCATION_SHEET_NAME + "!$A$" + FIRST_DATA_ROW + ":$A$" + countryListEndRow,
    "CountryList",
  );

  const blankListCell = LOCATION_SHEET_NAME + "!$Z$1";
  workbook.definedNames.add(blankListCell, "BlankLocationList");

  const stateNamesByCountryIndex = new Map<number, string[]>();

  activeCountries.forEach((country, countryOffset) => {
    const countryIndex = countryOffset + 1;
    const stateColumn = countryOffset + 2;
    const stateNames = Array.from(stateNamesByCountry.get(country.id)?.values() ?? []).sort((a, b) =>
      a.localeCompare(b),
    );
    stateNamesByCountryIndex.set(countryIndex, stateNames);

    if (stateNames.length === 0) {
      locationSheet.getCell(FIRST_DATA_ROW, stateColumn).value = "";
    } else {
      stateNames.forEach((stateName, index) => {
        locationSheet.getCell(FIRST_DATA_ROW + index, stateColumn).value = stateName;
      });
    }

    const lastRow = FIRST_DATA_ROW + Math.max(stateNames.length, 1) - 1;
    workbook.definedNames.add(
      LOCATION_SHEET_NAME +
        "!$" +
        excelColumnName(stateColumn) +
        "$" +
        FIRST_DATA_ROW +
        ":$" +
        excelColumnName(stateColumn) +
        "$" +
        lastRow,
      "States_" + countryIndex,
    );
  });

  let cityColumn = activeCountries.length + 2;
  activeCountries.forEach((country, countryOffset) => {
    const countryIndex = countryOffset + 1;
    const stateNames = stateNamesByCountryIndex.get(countryIndex) ?? [];
    const cityGroups = cityNamesByCountryState.get(country.id);

    stateNames.forEach((stateName, stateOffset) => {
      const stateIndex = stateOffset + 1;
      const names = Array.from(cityGroups?.get(normalized(stateName))?.values() ?? []).sort((a, b) =>
        a.localeCompare(b),
      );

      if (names.length === 0) {
        locationSheet.getCell(FIRST_DATA_ROW, cityColumn).value = "";
      } else {
        names.forEach((cityName, index) => {
          locationSheet.getCell(FIRST_DATA_ROW + index, cityColumn).value = cityName;
        });
      }

      const lastRow = FIRST_DATA_ROW + Math.max(names.length, 1) - 1;
      workbook.definedNames.add(
        LOCATION_SHEET_NAME +
          "!$" +
          excelColumnName(cityColumn) +
          "$" +
          FIRST_DATA_ROW +
          ":$" +
          excelColumnName(cityColumn) +
          "$" +
          lastRow,
        "Cities_" + countryIndex + "_" + stateIndex,
      );
      cityColumn += 1;
    });
  });

  const locationSample = [...sampleRow];
  locationSample[countryIndex] = "";
  locationSample[stateIndex] = "";
  locationSample[cityIndex] = "";

  const headerRow = importSheet.addRow(headers);
  importSheet.addRow(locationSample);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF1D4ED8" },
  };
  headerRow.alignment = { vertical: "middle" };
  importSheet.views = [{ state: "frozen", ySplit: 1 }];
  importSheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: headers.length },
  };
  importSheet.columns = headers.map((header) => ({
    width: Math.max(16, Math.min(34, header.length + 4)),
  }));

  const countryColumn = countryIndex + 1;
  const stateColumn = stateIndex + 1;
  const cityColumnIndex = cityIndex + 1;
  const countryReference = "$" + excelColumnName(countryColumn);
  const stateReference = "$" + excelColumnName(stateColumn);
  const validationOptions = {
    type: "list" as const,
    allowBlank: true,
    showErrorMessage: true,
    errorStyle: "stop",
    errorTitle: "Choose a listed location",
    error: "Select a value from the dropdown list.",
  };

  for (
    let rowNumber = FIRST_DATA_ROW;
    rowNumber < FIRST_DATA_ROW + TEMPLATE_ROW_COUNT;
    rowNumber += 1
  ) {
    const countryCell = `${countryReference}${rowNumber}`;
    const stateCell = `${stateReference}${rowNumber}`;
    importSheet.getCell(rowNumber, countryColumn).dataValidation = {
      ...validationOptions,
      formulae: ["CountryList"],
    };
    importSheet.getCell(rowNumber, stateColumn).dataValidation = {
      ...validationOptions,
      formulae: [
        `IFERROR(INDIRECT("States_"&MATCH(${countryCell},CountryList,0)),BlankLocationList)`,
      ],
    };
    importSheet.getCell(rowNumber, cityColumnIndex).dataValidation = {
      ...validationOptions,
      formulae: [
        `IFERROR(INDIRECT("Cities_"&MATCH(${countryCell},CountryList,0)&"_"&MATCH(${stateCell},INDIRECT("States_"&MATCH(${countryCell},CountryList,0)),0)),BlankLocationList)`,
      ],
    };
  }

  const output = await workbook.xlsx.writeBuffer();
  const arrayBuffer = new Uint8Array(output).buffer as ArrayBuffer;
  triggerDownload(fileName, arrayBuffer);
}

// Coloca o ícone e os dados da WM no executável (sem wine)
import fs from "fs";
import * as ResEdit from "resedit";
import * as PE from "pe-library";
const caminho = "dist/win-unpacked/WM Engenharia.exe";
const exe = PE.NtExecutable.from(fs.readFileSync(caminho), { ignoreCert: true });
const res = PE.NtExecutableResource.from(exe);
const ico = ResEdit.Data.IconFile.from(fs.readFileSync("icone.ico"));
ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, 1, 1033, ico.icons.map(i => i.data));
const vi = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0];
vi.setStringValues({ lang: 1033, codepage: 1200 }, { ProductName: "WM Engenharia", FileDescription: "WM Engenharia", CompanyName: "WM Engenharia Integrada", LegalCopyright: "WM Engenharia Integrada", OriginalFilename: "WM Engenharia.exe" });
vi.setFileVersion(1, 0, 0, 0, 1033); vi.setProductVersion(1, 0, 0, 0, 1033);
vi.outputToResourceEntries(res.entries);
res.outputResource(exe);
fs.writeFileSync(caminho, Buffer.from(exe.generate()));
console.log("ícone aplicado");
